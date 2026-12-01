// The customer's raw reference is a long id nobody can read. Owners see a short,
// stable label instead: "Customer #A3F9" (first 4 characters, uppercase).
// Shared by the conversations list, the thread header and the orders list so the
// same customer always shows the same label everywhere.
export function customerLabel(customerRef: string | null | undefined): string {
  const short = (customerRef ?? "").trim().slice(0, 4).toUpperCase();
  return short ? `Customer #${short}` : "Customer";
}
