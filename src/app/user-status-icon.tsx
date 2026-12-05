export function UserStatusIcon({ signedIn }: { signedIn: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
    >
      <circle cx="10" cy="8" r="3" />
      <path d="M4.5 19v-1a5.5 5.5 0 0 1 11 0v1" />
      {signedIn ? (
        <path d="m16 11 2 2 3-3" />
      ) : (
        <path d="m17 10 4 4m0-4-4 4" />
      )}
    </svg>
  );
}
