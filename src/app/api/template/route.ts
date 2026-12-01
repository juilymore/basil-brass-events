import * as XLSX from "xlsx";

export const GET = async () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["guest_id", "name", "email", "vip"],
    ["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"],
  ]), "Guests");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"],
    ["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45],
  ]), "Event");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="BasilBrass_Input_Template.xlsx"',
    },
  });
};
