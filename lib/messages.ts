// Flash messages shown after a form submit.
//
// URLs only ever carry a short code (lowercase_snake_case), e.g. `?error=price_invalid` or
// `?success=saved`. A page turns that code into text with flashMessage() below. Anything that is
// not in the dictionary gives null, and the input is never echoed back, so nobody can craft a
// link that makes our pages show a message of their own.
//
// Every code that lib/actions.ts, the auth routes or the auth pages put in a URL is listed here.
// Not a "use server" file on purpose: it is also imported by pages (server and client).

const ERROR_MESSAGES = {
  // --- Generic / access ---
  not_signed_in: "Please log in to continue.",
  not_authorized: "You don't have access to that business.",
  owner_only: "Only the business owner can do this.",
  missing_business: "Something went wrong with that page. Please refresh it and try again.",
  something_went_wrong: "Something went wrong on our side. Please try again in a moment.",

  // --- Log in / sign up / password ---
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Please confirm your email first - check your inbox for the link.",
  email_taken: "An account with that email already exists. Try logging in instead.",
  email_invalid: "Please enter a valid email address.",
  weak_password: "Password must be at least 8 characters.",
  full_name_required: "Please enter your name.",
  full_name_too_long: "Your name is too long. Please use 80 characters or fewer.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
  login_failed: "We couldn't log you in. Please try again.",
  signup_failed: "We couldn't create your account. Please try again.",
  link_expired:
    "That link has expired or was already used. Please log in, or use \"Forgot password?\" to get a new link.",
  password_mismatch: "Passwords don't match.",
  password_update_failed: "We couldn't update your password. Please try again.",

  // --- AI knowledge ---
  type_invalid: "Please choose Product, FAQ or Policy.",
  title_required: "Please enter a title.",
  title_too_long: "The title is too long. Please use 120 characters or fewer.",
  details_required: "Please enter the details.",
  details_too_long: "The details are too long. Please use 2,000 characters or fewer.",
  price_invalid: "Enter the price as a plain number, like 2500 or 2500.50.",
  price_decimals: "The price can have at most 2 decimal places.",
  price_too_high: "The price can't be more than 100,000,000,000.",
  stock_invalid: "Stock must be a whole number from 0 to 1,000,000, or left blank.",
  image_invalid: "That image can't be used. Please upload it again.",

  // --- Settings ---
  avatar_invalid: "That profile picture can't be used. Please upload it again.",
  wallpaper_invalid: "That wallpaper image can't be used. Please upload it again.",
  color_invalid: "Choose a colour in the format #RRGGBB, for example #14213D.",
  location_too_long: "The location is too long. Please use 200 characters or fewer.",
  working_hours_too_long: "The working hours are too long. Please use 200 characters or fewer.",

  // --- Payment methods ---
  payment_type_invalid: "Please choose a payment type.",
  payment_label_too_long: "The label is too long. Please use 80 characters or fewer.",
  bank_details_required: "Please fill in the bank name, account name and account number.",
  bank_name_too_long: "The bank name is too long. Please use 100 characters or fewer.",
  account_name_too_long: "The account name is too long. Please use 120 characters or fewer.",
  account_number_invalid: "The account number must be exactly 10 digits.",
  payment_link_invalid: "Please enter a valid payment link.",
  payment_link_not_https: "The payment link must start with https://",
  payment_link_wrong_host_paystack:
    "That doesn't look like a Paystack link. It should be on paystack.com or paystack.shop.",
  payment_link_wrong_host_flutterwave:
    "That doesn't look like a Flutterwave link. It should be on flutterwave.com or flutw.co.",
  payment_link_too_long: "The payment link is too long. Please use 500 characters or fewer.",

  // --- Team ---
  invite_email_invalid: "Enter a valid email address.",
  team_plan_required: "Team accounts are available on Growth and Business plans.",
  invite_self: "You can't invite yourself.",
  invite_already_invited: "That email has already been invited.",
  invite_already_member: "That person is already on your team.",
  team_full: "Your team is full. You can have up to 10 people, including invites that are still pending.",
} as const;

const SUCCESS_MESSAGES = {
  saved: "Saved.",
  item_added: "Added to your AI's knowledge.",
  payment_added: "Payment method added.",
  invite_sent: "Invited. They'll get access once they sign up (or log in) with that email and confirm it.",
  reset_email_sent: "If an account exists for that email, we've sent a link to reset the password.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;
export type SuccessCode = keyof typeof SUCCESS_MESSAGES;

// Human text for a known code, or null for anything else (missing, unknown, not a string, or a
// name like "constructor"). It never returns the input itself.
export function flashMessage(kind: "error" | "success", code: string | null | undefined): string | null {
  if (typeof code !== "string") return null;
  const table: Record<string, string> = kind === "error" ? ERROR_MESSAGES : SUCCESS_MESSAGES;
  return Object.prototype.hasOwnProperty.call(table, code) ? table[code] : null;
}
