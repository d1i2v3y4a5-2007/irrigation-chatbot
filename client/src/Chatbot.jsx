// client/src/Chatbot.jsx
import { useState, useEffect, useRef } from "react";
import axios from "axios";

// Backend API URL
const API = "http://localhost:4000"; // adjust if needed

// Utility to create/reuse sessionId
function getOrCreateSessionId() {
  let id = localStorage.getItem("sessionId");
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    localStorage.setItem("sessionId", id);
  }
  return id;
}

export default function Chatbot() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [crop, setCrop] = useState("");
  const [sessionId, setSessionId] = useState(null);

  // --- Speech-to-Text
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const [recording, setRecording] = useState(false);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => audioChunksRef.current.push(e.data);
      mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        const formData = new FormData();
        formData.append('audio', blob);

        try {
          const res = await axios.post(`${API}/api/speech-to-text`, formData);
          if (res.data.text) {
            setInput(res.data.text);
            sendMessage(); // send it automatically
          }
        } catch (err) {
          console.error(err);
          alert('⚠️ Speech recognition failed.');
        }
      };

      mediaRecorder.start();
      setRecording(true);
    } catch (err) {
      console.error(err);
      alert('⚠️ Cannot access microphone.');
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current.stop();
    setRecording(false);
  };

  // 🔹 Initialize session and trigger greeting once
  useEffect(() => {
    const id = getOrCreateSessionId();
    setSessionId(id);

    (async () => {
      try {
        const res = await axios.post(`${API}/api/chat`, {
          sessionId: id,
          message: "hi",
        });
        setMessages([{ sender: "bot", text: res.data.reply }]);
      } catch (err) {
        console.error(err);
        setMessages([{ sender: "bot", text: "⚠️ Could not contact server." }]);
      }
    })();
  }, []);

  // Append new message
  const append = (m) => setMessages((prev) => [...prev, m]);

  // 🔹 Send user message
  const sendMessage = async () => {
    if (!input) return;
    const text = input.trim();

    append({ sender: "user", text });
    setInput("");

    try {
      const res = await axios.post(`${API}/api/chat`, {
        sessionId,
        message: text,
      });
      append({ sender: "bot", text: res.data.reply });
    } catch (err) {
      console.error(err);
      append({ sender: "bot", text: "⚠️ Error from server. Try again." });
    }
  };

  // 🔹 Save irrigation schedule
  const saveSchedule = async () => {
    try {
      await axios.post(`${API}/api/schedule`, { email, phone, date, crop });
      alert("✅ Schedule saved! You will get reminders.");
      setEmail("");
      setPhone("");
      setDate("");
      setCrop("");
    } catch (err) {
      alert("⚠️ Could not save schedule.");
    }
  };

  // Send on Enter key
  const handleKey = (e) => {
    if (e.key === "Enter") sendMessage();
  };

  return (
    <div style={{ padding: 20, maxWidth: 800 }}>
      <h2>🌾 Farmer Chatbot</h2>

      {/* Chat Window */}
      <div
        style={{
          border: "1px solid #ccc",
          padding: 10,
          minHeight: 300,
          marginBottom: 10,
          background: "#fafafa",
          overflowY: "auto",
        }}
      >
        {messages.map((msg, i) => (
          <div key={i} style={{ margin: "5px 0" }}>
            <b>{msg.sender === "user" ? "👩‍🌾 You" : "🤖 Bot"}:</b>{" "}
            {msg.text}
          </div>
        ))}
      </div>

      {/* Input Box */}
      <input
        type="text"
        value={input}
        placeholder="Ask something..."
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={handleKey}
        style={{ width: "65%", marginTop: 10 }}
      />
      <button onClick={sendMessage} style={{ marginLeft: 6 }}>
        Send
      </button>

      {/* Speech Button */}
      <button
        onClick={recording ? stopRecording : startRecording}
        style={{ marginLeft: 6 }}
      >
        {recording ? '⏹ Stop' : '🎤 Speak'}
      </button>

      <hr style={{ margin: "20px 0" }} />

      {/* Irrigation Schedule Form */}
      <h3>📅 Set Irrigation Schedule</h3>
      <input
        type="text"
        placeholder="Crop (e.g., Wheat)"
        value={crop}
        onChange={(e) => setCrop(e.target.value)}
        style={{ marginRight: 6 }}
      />
      <input
        type="datetime-local"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        style={{ marginRight: 6 }}
      />
      <input
        type="email"
        placeholder="Your Email (optional)"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        style={{ marginRight: 6 }}
      />
      <input
        type="tel"
        placeholder="Your Phone (optional)"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        style={{ marginRight: 6 }}
      />
      <button onClick={saveSchedule}>Save Schedule</button>
    </div>
  );
}
