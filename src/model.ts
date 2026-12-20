export type Flight = {
  id: string;
  date: string;
  from: string;
  to: string;
  number: string;
  airline: string;
  status: "confirmed" | "review" | "cancelled";
  reason?: string;
  bookingKey?: string;
};
