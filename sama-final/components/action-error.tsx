// The small inline error shown next to a control after a failed action.
export default function ActionError({ message, className = "" }: { message: string | null; className?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className={`text-xs text-gold ${className}`}>
      {message}
    </p>
  );
}
