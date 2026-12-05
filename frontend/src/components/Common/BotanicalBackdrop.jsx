import React from 'react';

/**
 * Lightweight, non-interactive minimal botanical corner backdrop.
 * Uses pure inline SVG line-art and soft sage washes to frame outer margins
 * without interfering with financial figures, charts, or mobile navigation.
 */
const BotanicalBackdrop = ({ variant = 'app' }) => (
  <div className={`botanical-backdrop botanical-backdrop-${variant}`} aria-hidden="true">
    {/* Top-Right Corner Botanical Sprig */}
    <svg
      className="botanical-sprig botanical-sprig-top-right"
      viewBox="0 0 260 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M254 8C214 34 176 74 146 128C136 146 127 166 122 186"
        stroke="#A3B89D"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M214 38C188 30 162 36 144 54C166 64 194 58 214 38Z"
        fill="#E8EFE5"
        stroke="#A3B89D"
        strokeWidth="1.2"
        opacity="0.72"
      />
      <path
        d="M192 64C212 80 224 102 222 126C198 116 184 94 192 64Z"
        fill="#E8EFE5"
        stroke="#A3B89D"
        strokeWidth="1.2"
        opacity="0.62"
      />
      <path
        d="M166 96C138 92 114 104 100 126C124 134 150 122 166 96Z"
        fill="#E8EFE5"
        stroke="#10B981"
        strokeOpacity="0.28"
        strokeWidth="1.15"
        opacity="0.68"
      />
      <path
        d="M148 126C172 136 186 156 188 180C164 172 148 154 148 126Z"
        fill="#F4F2E9"
        stroke="#A3B89D"
        strokeWidth="1.15"
        opacity="0.7"
      />
      <path
        d="M132 154C110 156 92 168 82 188C104 190 122 178 132 154Z"
        fill="#E8EFE5"
        stroke="#A3B89D"
        strokeWidth="1.1"
        opacity="0.55"
      />
      <circle cx="228" cy="24" r="3" fill="#10B981" opacity="0.2" />
      <circle cx="110" cy="198" r="2.5" fill="#A3B89D" opacity="0.35" />
    </svg>

    {/* Bottom-Left Corner Olive/Eucalyptus Stem */}
    <svg
      className="botanical-sprig botanical-sprig-bottom-left"
      viewBox="0 0 260 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M8 212C48 182 86 142 114 92C124 74 132 54 138 34"
        stroke="#A3B89D"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.5"
      />
      <path
        d="M44 182C70 190 96 184 114 166C92 156 64 162 44 182Z"
        fill="#E8EFE5"
        stroke="#A3B89D"
        strokeWidth="1.2"
        opacity="0.68"
      />
      <path
        d="M68 156C46 140 34 118 36 94C60 104 74 126 68 156Z"
        fill="#F4F2E9"
        stroke="#A3B89D"
        strokeWidth="1.2"
        opacity="0.65"
      />
      <path
        d="M94 124C122 128 146 116 160 94C136 86 110 98 94 124Z"
        fill="#E8EFE5"
        stroke="#10B981"
        strokeOpacity="0.25"
        strokeWidth="1.15"
        opacity="0.66"
      />
      <path
        d="M112 94C88 84 74 64 72 40C96 48 112 66 112 94Z"
        fill="#E8EFE5"
        stroke="#A3B89D"
        strokeWidth="1.15"
        opacity="0.58"
      />
      <path
        d="M128 66C148 64 166 52 174 32C152 30 136 42 128 66Z"
        fill="#E8EFE5"
        stroke="#A3B89D"
        strokeWidth="1.1"
        opacity="0.5"
      />
      <circle cx="28" cy="196" r="3" fill="#10B981" opacity="0.18" />
    </svg>
  </div>
);

export default BotanicalBackdrop;

