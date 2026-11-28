import React from 'react';
import type { MilestoneChip } from '../utils/recoveryLogic';

interface RecoveryChipBadgeProps {
  chip: MilestoneChip;
  unlocked?: boolean;
  size?: number;
  className?: string;
}

/**
 * Digital recovery keepsake medallion with stage-specific colorways,
 * AA/NA-inspired circle-and-triangle geometric lines, and the Dry Ground sprout emblem.
 */
export const RecoveryChipBadge: React.FC<RecoveryChipBadgeProps> = ({
  chip,
  unlocked = true,
  size = 104,
  className = '',
}) => {
  const gradId = `dgr-chip-${chip.id}-${size}`;
  const topHex = unlocked ? chip.faceTopHex : '#747f7c';
  const bottomHex = unlocked ? chip.faceBottomHex : '#4c5653';
  const ringHex = unlocked ? chip.outerRingHex : '#9ca5a2';
  const triHex = unlocked ? chip.triangleHex : '#c9d1ce';
  const textHex = unlocked ? chip.textHex : '#e6ece9';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={`shrink-0 select-none ${className}`}
      role="img"
      aria-label={`${chip.label} Dry Ground Recovery digital chip (${chip.stageColorName})`}
    >
      <defs>
        <linearGradient id={gradId} x1="18%" y1="10%" x2="84%" y2="92%">
          <stop offset="0%" stopColor={topHex} />
          <stop offset="100%" stopColor={bottomHex} />
        </linearGradient>
      </defs>

      {/* Outer metallic/enamel rim */}
      <circle cx="100" cy="100" r="96" fill={ringHex} />
      <circle cx="100" cy="100" r="89" fill={`url(#${gradId})`} />

      {/* Milled inner ring */}
      <circle
        cx="100"
        cy="100"
        r="80"
        fill="none"
        stroke={triHex}
        strokeOpacity="0.45"
        strokeWidth="1.8"
        strokeDasharray="3 4"
      />
      <circle
        cx="100"
        cy="100"
        r="73"
        fill="none"
        stroke={triHex}
        strokeOpacity="0.72"
        strokeWidth="2.2"
      />

      {/* AA/NA-inspired equilateral triangle geometry inside the circle */}
      <polygon
        points="100,28 162,136 38,136"
        fill="none"
        stroke={triHex}
        strokeOpacity="0.88"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Subtle inner echo triangle for medallion depth */}
      <polygon
        points="100,36 154,130 46,130"
        fill="none"
        stroke={triHex}
        strokeOpacity="0.28"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Dry Ground Recovery sprout emblem nestled at top apex */}
      <g transform="translate(80, 44) scale(0.21)" aria-hidden="true">
        <path
          d="M95 128C66 113 58 86 66 57c26 4 41 22 35 52"
          fill="none"
          stroke={triHex}
          strokeWidth="13"
          strokeLinecap="round"
        />
        <path
          d="M97 126c35-20 44-45 34-77-29 10-42 31-34 57"
          fill="none"
          stroke={triHex}
          strokeWidth="13"
          strokeLinecap="round"
        />
        <path
          d="M96 146v-47"
          stroke={triHex}
          strokeWidth="12"
          strokeLinecap="round"
        />
      </g>

      {/* Center milestone duration */}
      <text
        x="100"
        y="114"
        textAnchor="middle"
        fill={textHex}
        fontFamily="Georgia, serif"
        fontWeight="700"
        fontSize={chip.shortLabel.length > 3 ? '30' : '36'}
        letterSpacing="-0.5"
      >
        {chip.shortLabel}
      </text>

      {/* Dry Ground inscription below base of triangle */}
      <text
        x="100"
        y="153"
        textAnchor="middle"
        fill={triHex}
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="700"
        fontSize="9.5"
        letterSpacing="2.2"
      >
        DRY GROUND
      </text>
      <text
        x="100"
        y="165"
        textAnchor="middle"
        fill={textHex}
        fillOpacity="0.82"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="600"
        fontSize="7.2"
        letterSpacing="1.6"
      >
        ONE DAY AT A TIME
      </text>
    </svg>
  );
};
