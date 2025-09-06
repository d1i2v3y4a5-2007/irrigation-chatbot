require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const nodemailer = require('nodemailer');
const cron = require('node-cron');
const twilio = require('twilio');

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());

const PORT = process.env.PORT || 4000;
const OWM_KEY = process.env.OWM_KEY || null;

// ---------------- Nodemailer Setup ----------------
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

transporter.verify((err, success) => {
  if (err) console.error("❌ Mail server connection failed:", err);
  else console.log("✅ Mail server ready");
});

// ---------------- Twilio Setup ----------------
const twilioClient = twilio(process.env.TWILIO_SID, process.env.TWILIO_AUTH_TOKEN);
const TWILIO_PHONE = process.env.TWILIO_PHONE;

// ---------------- Stores ----------------
const schedules = [];
const sessions = {};

// ---------------- Helpers ----------------
function makeSessionId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------------- Chatbot Endpoint ----------------
app.post('/api/chat', async (req, res) => {
  let { sessionId, message, email, phone } = req.body;
  message = (message || '').trim();

  if (!sessionId) {
    sessionId = makeSessionId();
    sessions[sessionId] = { expected: 'greeting', data: {} };
  }
  if (!sessions[sessionId]) sessions[sessionId] = { expected: 'greeting', data: {} };
  const session = sessions[sessionId];

  // Save email/phone if provided
  if (email) session.data.email = email;
  if (phone) session.data.phone = phone;

  // Handle restart
  if (message.toLowerCase() === 'restart' || message.toLowerCase() === 'start over') {
    sessions[sessionId] = { expected: 'greeting', data: {} };
    return res.json({ reply: 'Okay — restarted. Hello! What crop are you growing?', sessionId });
  }

  let reply = '';

  // ---------------- State Machine ----------------
  if (session.expected === 'greeting' || message.toLowerCase() === 'hello') {
    reply = 'Hello! 👋 What crop are you growing?';
    session.expected = 'crop';
    return res.json({ reply, sessionId });
  }

  if (session.expected === 'crop') {
    session.data.crop = message;
    session.expected = 'soil';
    reply = `Great — you are growing "${session.data.crop}". What is your soil type? (e.g., loamy, clay, sandy)`;
    return res.json({ reply, sessionId });
  }

  if (session.expected === 'soil') {
    session.data.soil = message;
    session.expected = 'place';
    reply = `Thanks. Please tell me your location (city name or coordinates like "12.97,77.59").`;
    return res.json({ reply, sessionId });
  }

  if (session.expected === 'place') {
    session.data.place = message;

    // ---------------- Fetch Weather ----------------
    let weatherSummary = '';
    let temp = 0;
    let rain = 0;

    if (OWM_KEY) {
      try {
        let weatherData;
        const coordMatch = message.match(/^\s*([-+]?\d+(\.\d+)?)[ ,]+([-+]?\d+(\.\d+)?)\s*$/);
        if (coordMatch) {
          const lat = coordMatch[1], lon = coordMatch[3];
          const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&appid=${OWM_KEY}`;
          const r = await axios.get(url);
          weatherData = r.data;
        } else {
          const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(message)}&units=metric&appid=${OWM_KEY}`;
          const r = await axios.get(url);
          weatherData = r.data;
        }

        const weatherDesc = weatherData.weather?.[0]?.description ?? 'unknown';
        temp = weatherData.main?.temp ?? 0;
        const humidity = weatherData.main?.humidity ?? 'unknown';
        rain = (weatherData.rain?.['1h'] || weatherData.rain?.['3h']) || 0;

        weatherSummary = `Current weather in ${session.data.place}: ${weatherDesc}, temp ${temp}°C, humidity ${humidity}%, recent rain ${rain}mm.`;
      } catch (err) {
        weatherSummary = `Weather lookup failed for "${session.data.place}".`;
      }
    }

    // ---------------- Generate Irrigation Advice ----------------
    let irrigationAdvice = '';
    if (temp >= 35) {
      irrigationAdvice = 'Hot weather — increase irrigation frequency and consider drip irrigation.';
    } else if (rain >= 5) {
      irrigationAdvice = 'Recent rain is sufficient; you can delay irrigation.';
    } else {
      irrigationAdvice = 'No recent rain — schedule irrigation soon using light or drip watering.';
    }

    // ---------------- Send Immediate Email/SMS ----------------
    try {
      if (session.data.email) {
        await transporter.sendMail({
          from: process.env.EMAIL_USER,
          to: session.data.email,
          subject: `Irrigation Advice for ${session.data.crop}`,
          text: irrigationAdvice
        });
        console.log(`✅ Email sent to ${session.data.email}`);
      }

      if (session.data.phone) {
        await twilioClient.messages.create({
          body: `💧 Reminder: Irrigate your ${session.data.crop} field. Advice: ${irrigationAdvice}`,
          from: TWILIO_PHONE,
          to: session.data.phone
        });
        console.log(`✅ SMS sent to ${session.data.phone}`);
      }
    } catch (err) {
      console.error('Notification error:', err);
    }

    reply = `${weatherSummary}\n\nIrrigation advice:\n${irrigationAdvice}`;
    session.expected = 'done';
    return res.json({ reply, sessionId });
  }

  // ---------------- Fallback Keyword Responses ----------------
  if (message.toLowerCase().includes("weather")) {
    const city = message.split("in")[1]?.trim() || "Delhi";
    try {
      const weatherRes = await axios.get(
        `https://api.openweathermap.org/data/2.5/weather?q=${city}&appid=${OWM_KEY}&units=metric`
      );
      const weather = weatherRes.data;
      reply = `The weather in ${city} is ${weather.weather[0].description} with a temperature of ${weather.main.temp}°C.`;
    } catch (err) {
      reply = "Sorry, I couldn't fetch the weather right now.";
    }
    return res.json({ reply, sessionId });
  }

  if (message.toLowerCase().includes("soil")) {
    reply = "Based on your soil type, you can grow paddy, wheat, or maize.";
    return res.json({ reply, sessionId });
  }

  if (message.toLowerCase().includes("irrigation")) {
    reply = "Drip irrigation is the most water-efficient technique for your crops.";
    return res.json({ reply, sessionId });
  }

  reply = `If you need to check another field, say "restart".`;
  return res.json({ reply, sessionId });
});

// ---------------- Schedule Endpoint ----------------
app.post('/api/schedule', (req, res) => {
  const { email, phone, date, crop } = req.body;
  if ((!email && !phone) || !date || !crop) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  schedules.push({ email, phone, date, crop, sent: false });
  return res.json({ ok: true, msg: 'Schedule saved successfully' });
});

// ---------------- Cron Job ----------------
cron.schedule('* * * * *', async () => {
  const now = new Date();
  for (let s of schedules) {
    if (!s.sent && new Date(s.date) <= now) {
      try {
        if (s.email) {
          await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: s.email,
            subject: 'Irrigation Reminder 💧',
            text: `Reminder: Time to irrigate your ${s.crop} field. Scheduled time: ${s.date}`
          });
          console.log(`✅ Email reminder sent to ${s.email}`);
        }
        if (s.phone) {
          await twilioClient.messages.create({
            body: `💧 Reminder: Time to irrigate your ${s.crop} field. Scheduled time: ${s.date}`,
            from: TWILIO_PHONE,
            to: s.phone
          });
          console.log(`✅ SMS reminder sent to ${s.phone}`);
        }
        s.sent = true;
      } catch (err) {
        console.error('Notification error:', err);
      }
    }
  }
});

// ---------------- Start Server ----------------
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
const multer = require('multer');
const fs = require('fs');
const OpenAI = require('openai');

const upload = multer({ dest: 'uploads/' });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Endpoint: Receive audio and convert to text
app.post('/api/speech-to-text', upload.single('audio'), async (req, res) => {
  const filePath = req.file.path;
  try {
    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(filePath),
      model: 'whisper-1',
    });
    fs.unlinkSync(filePath); // remove temp file
    res.json({ text: transcription.text });
  } catch (err) {
    console.error('Speech-to-text error:', err);
    res.status(500).json({ text: '', error: 'Failed to transcribe audio' });
  }
});
