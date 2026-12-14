import React from 'react';

export function AvitroLogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 56" fill="none" className={className} aria-hidden="true">
      <path d="M32 4L6 50H18L32 24L46 50H58L32 4Z" fill="currentColor" />
      <path d="M12 48C24 34 38 24 54 18C41 27 29 37 21 50H12V48Z" fill="#A3E635" />
    </svg>
  );
}

const COLOR_HEX_MAP: Record<string, string> = {
  black: '#18181B',
  obsidian: '#121214',
  white: '#F4F4F5',
  chalk: '#F4F4F5',
  charcoal: '#27272A',
  graphite: '#3F3F46',
  olive: '#4D5D3B',
  navy: '#1E293B',
  cream: '#E7E5E4',
  crimson: '#991B1B',
  lime: '#A3E635',
};

function resolveColorHex(colorName: string): string {
  const key = colorName.trim().toLowerCase();
  return COLOR_HEX_MAP[key] || '#18181B';
}

export function GarmentVisual({
  name,
  categoryName,
  color = 'Black',
  imageUrl,
  isPlaceholder = true,
  className = 'w-full h-full',
  showPlaceholderBadge = true,
}: {
  name: string;
  categoryName: string;
  color?: string;
  imageUrl?: string;
  isPlaceholder?: boolean;
  className?: string;
  showPlaceholderBadge?: boolean;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-zinc-100 ${className}`}>
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const fill = resolveColorHex(color);
  const isLight = fill === '#F4F4F5' || fill === '#E7E5E4' || fill === '#A3E635';
  const stroke = isLight ? '#27272A' : '#3F3F46';
  const markColor = isLight ? '#09090B' : '#FFFFFF';
  const catLower = categoryName.toLowerCase();
  const isHoodie = catLower.includes('hoodie');
  const isJersey = catLower.includes('jersey');
  const isOversized = catLower.includes('oversized');

  return (
    <div className={`relative flex flex-col items-center justify-center bg-zinc-100 select-none overflow-hidden ${className}`}>
      <svg viewBox="0 0 240 240" className="w-3/4 h-3/4 drop-shadow-sm" aria-label={`${name} studio silhouette`}>
        {isHoodie ? (
          <g>
            {/* Hood */}
            <path
              d="M84 36C84 22 156 22 156 36L164 56H76L84 36Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="2.5"
            />
            {/* Hoodie Body & Sleeves */}
            <path
              d="M76 56L34 86L48 148L72 138V204H168V138L192 148L206 86L164 56H76Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Kangaroo Pocket */}
            <path
              d="M88 152H152L160 186H80L88 152Z"
              fill="none"
              stroke={stroke}
              strokeWidth="1.8"
            />
            {/* Drawstrings */}
            <line x1="108" y1="58" x2="105" y2="96" stroke={markColor} strokeWidth="2" opacity="0.6" />
            <line x1="132" y1="58" x2="135" y2="96" stroke={markColor} strokeWidth="2" opacity="0.6" />
          </g>
        ) : isJersey ? (
          <g>
            {/* Athletic V-Neck Jersey */}
            <path
              d="M84 44L120 70L156 44L198 68L186 112L166 104V202H74V104L54 112L42 68L84 44Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M84 44L120 70L156 44" fill="none" stroke="#A3E635" strokeWidth="3" />
            <line x1="74" y1="104" x2="74" y2="202" stroke="#A3E635" strokeWidth="2" opacity="0.7" />
            <line x1="166" y1="104" x2="166" y2="202" stroke="#A3E635" strokeWidth="2" opacity="0.7" />
          </g>
        ) : (
          <g>
            {/* Basic / Oversized Tee */}
            <path
              d={
                isOversized
                  ? 'M86 44C98 56 142 56 154 44L208 72L192 122L168 112V202H72V112L48 122L32 72L86 44Z'
                  : 'M88 46C100 58 140 58 152 46L198 70L184 114L164 106V200H76V106L56 114L42 70L88 46Z'
              }
              fill={fill}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path
              d="M88 46C100 62 140 62 152 46"
              fill="none"
              stroke={stroke}
              strokeWidth="2"
            />
          </g>
        )}

        {/* AVITRO Chest Crest */}
        <g transform="translate(106, 92) scale(0.42)">
          <path d="M32 4L6 50H18L32 24L46 50H58L32 4Z" fill={markColor} />
          <path d="M12 48C24 34 38 24 54 18C41 27 29 37 21 50H12V48Z" fill="#A3E635" />
        </g>
      </svg>

      {isPlaceholder && showPlaceholderBadge && (
        <span className="absolute bottom-2.5 left-3 text-[11px] font-medium tracking-wide text-zinc-500">
          Studio Placeholder · {color}
        </span>
      )}
    </div>
  );
}
