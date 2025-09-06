import { useEffect, useState } from "react";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import axios from "axios";

const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function CalendarView() {
  const [schedules, setSchedules] = useState([]);
  const [value, setValue] = useState(new Date());
  const [selectedDaySchedules, setSelectedDaySchedules] = useState([]);

  useEffect(() => {
    axios.get(`${API}/api/schedules`)
      .then((res) => setSchedules(res.data))
      .catch((err) => console.error("Error fetching schedules:", err));
  }, []);

  const handleDateClick = (date) => {
    setValue(date);
    const dayStr = date.toISOString().split("T")[0];
    const filtered = schedules.filter((s) => s.date.startsWith(dayStr));
    setSelectedDaySchedules(filtered);
  };

  // Highlight days with schedules
  const tileClassName = ({ date, view }) => {
    if (view === "month") {
      const dayStr = date.toISOString().split("T")[0];
      if (schedules.find((s) => s.date.startsWith(dayStr))) {
        return "highlight"; // CSS class for marking
      }
    }
    return null;
  };

  return (
    <div style={{ padding: 20, maxWidth: 400 }}>
      <h2>📅 Irrigation Schedule</h2>
      <Calendar
        value={value}
        onClickDay={handleDateClick}
        tileClassName={tileClassName}
      />

      <div style={{ marginTop: 20 }}>
        <h3>Reminders for {value.toDateString()}:</h3>
        {selectedDaySchedules.length === 0 ? (
          <p>No reminders scheduled.</p>
        ) : (
          <ul>
            {selectedDaySchedules.map((s, i) => (
              <li key={i}>
                💧 {s.crop} —{" "}
                {new Date(s.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                {s.email && <span> (📧 {s.email})</span>}
                {s.phone && <span> (📱 {s.phone})</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
