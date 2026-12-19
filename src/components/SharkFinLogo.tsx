export function SharkFinLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <div
      className={`${className} rounded-[8px] bg-[#0F5132] shrink-0 flex items-center justify-center`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        className="w-[68%] h-[68%]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M5 23.5H27"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M7.5 23.5C11.5 19.5 14.5 14.2 16.5 7.5C18.5 13 21.5 18 24.5 21C20.5 19.6 17.8 20.4 15.5 22.8"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
