import React from 'react';

interface LogoProps {
  size?: number;
}

/**
 * Original clean ChurchDesk SVG icon mark:
 * Warm amber-gold rounded presentation screen frame with subtle dual projection rays.
 */
export const Logo: React.FC<LogoProps> = ({ size = 26 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="2" y="2" width="28" height="28" rx="8" fill="#191818" stroke="#FCDF50" strokeWidth="2" />
    <rect x="7" y="8.5" width="18" height="12" rx="2.5" fill="#2A2618" stroke="#FCDF50" strokeWidth="1.5" />
    <path d="M16 11V18M13 13.7H19" stroke="#FDF7E8" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M11 23.5H21" stroke="#F5A524" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
