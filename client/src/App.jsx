import Chatbot from "./Chatbot";
import CalendarView from "./CalendarView";

export default function App() {
  return (
    <div style={{ padding: 20 }}>
      <h1>Irrigation Chatbot</h1>
      <p>Welcome farmer 👨‍🌾 — your AI irrigation assistant.</p>

      <div style={{ display: "flex", gap: 40, marginTop: 20 }}>
        <Chatbot />
        <CalendarView />
      </div>
    </div>
  );
}
