import React, { useRef, useState } from 'react';

interface JhanpiBox3DProps {
  /** Opens the lid with light spilling out (on unlock, drag-over, or hover) */
  lidOpen?: boolean;
  /** Size scale: 'sm' for compact headers, 'md' for dashboard hero, 'lg' for PIN portal */
  size?: 'sm' | 'md' | 'lg';
  /** Allow dragging to spin the 3D box manually */
  draggable?: boolean;
  /** Show soft rain-mint light rays rising out when opened */
  lightSpill?: boolean;
  /** Optional subtle ambient bob */
  floating?: boolean;
  className?: string;
}

const DIMENSIONS = {
  sm: { w: 88, h: 56, d: 68, lidH: 18 },
  md: { w: 126, h: 78, d: 96, lidH: 24 },
  lg: { w: 152, h: 92, d: 112, lidH: 28 },
};

const weavePatternStyle: React.CSSProperties = {
  backgroundImage: `
    repeating-linear-gradient(
      45deg,
      rgba(126, 240, 212, 0.14) 0px,
      rgba(126, 240, 212, 0.14) 2px,
      transparent 2px,
      transparent 10px
    ),
    repeating-linear-gradient(
      -45deg,
      rgba(142, 162, 255, 0.16) 0px,
      rgba(142, 162, 255, 0.16) 2px,
      transparent 2px,
      transparent 10px
    )
  `,
};

/**
 * Pure CSS 3D woven Bengali ঝাঁপি box.
 * Uses hardware-accelerated transform-style: preserve-3d (zero WebGL overhead).
 * Supports pointer tilt, drag-to-spin, hinged lid lift, and monsoon light spill.
 */
export const JhanpiBox3D: React.FC<JhanpiBox3DProps> = ({
  lidOpen = false,
  size = 'md',
  draggable = true,
  lightSpill = true,
  floating = true,
  className = '',
}) => {
  const { w, h, d, lidH } = DIMENSIONS[size];
  const halfW = w / 2;
  const halfD = d / 2;

  const [hovered, setHovered] = useState(false);
  const [rot, setRot] = useState({ x: -16, y: -26 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: -16,
    origY: -26,
  });

  const isOpen = lidOpen || hovered;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggable) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: rot.x,
      origY: rot.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setRot({
        x: Math.max(-45, Math.min(18, dragRef.current.origX - dy * 0.42)),
        y: dragRef.current.origY + dx * 0.65,
      });
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const ny = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    setRot({
      x: -16 - ny * 11,
      y: -26 + nx * 20,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handlePointerLeave = () => {
    dragRef.current.active = false;
    setHovered(false);
    setRot({ x: -16, y: -26 });
  };

  return (
    <div
      className={`relative select-none flex items-center justify-center ${
        draggable ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className}`}
      style={{
        width: w + 84,
        height: h + lidH + 76,
        perspective: '900px',
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      aria-hidden="true"
    >
      {/* Ground reflection shadow */}
      <div
        className="pointer-events-none absolute rounded-full transition-all duration-500"
        style={{
          width: w * 1.15,
          height: d * 0.32,
          bottom: 10,
          background:
            'radial-gradient(ellipse at center, color-mix(in srgb, var(--mj-secondary) 28%, rgba(0,0,0,0.55)) 0%, transparent 72%)',
          transform: isOpen ? 'scale(1.08)' : 'scale(1)',
          opacity: isOpen ? 0.9 : 0.65,
        }}
      />

      {/* Ambient float wrapper */}
      <div className={floating && !dragRef.current.active ? 'mj-float-slow' : ''}>
        {/* 3D Root */}
        <div
          style={{
            width: w,
            height: h,
            position: 'relative',
            transformStyle: 'preserve-3d',
            transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`,
            transition: dragRef.current.active
              ? 'none'
              : 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Soft monsoon light spill radiating from inside when lid opens */}
          {lightSpill && (
            <div
              className="pointer-events-none absolute left-1/2 top-0"
              style={{
                width: w * 1.25,
                height: h * 1.65,
                transform: `translate(-50%, ${isOpen ? '-92%' : '-45%'}) translateZ(0px) scale(${isOpen ? 1 : 0.5})`,
                background:
                  'radial-gradient(ellipse 58% 68% at 50% 92%, rgba(126, 240, 212, 0.58) 0%, rgba(142, 162, 255, 0.28) 42%, transparent 74%)',
                opacity: isOpen ? 1 : 0,
                filter: 'blur(8px)',
                transition: 'opacity 480ms ease, transform 560ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
          )}

          {/* FRONT FACE — woven ঝাঁপি body + marigold clasp */}
          <div
            style={{
              ...weavePatternStyle,
              position: 'absolute',
              width: w,
              height: h,
              transform: `translateZ(${halfD}px)`,
              borderRadius: '6px 6px 14px 14px',
              backgroundColor: '#121E33',
              border: '1.5px solid rgba(142, 162, 255, 0.48)',
              boxShadow: 'inset 0 -18px 28px rgba(7, 11, 20, 0.58)',
            }}
          >
            {/* Horizontal woven band */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: '46%',
                height: '12%',
                borderTop: '1px solid rgba(126, 240, 212, 0.28)',
                borderBottom: '1px solid rgba(126, 240, 212, 0.28)',
                background: 'rgba(24, 39, 64, 0.55)',
              }}
            />
            {/* Warm marigold brass clasp */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: -6,
                width: Math.round(w * 0.16),
                height: 15,
                transform: 'translateX(-50%)',
                borderRadius: 5,
                background: 'linear-gradient(180deg, #F6D893 0%, #D9A744 100%)',
                border: '1px solid rgba(7, 11, 20, 0.85)',
                boxShadow: isOpen
                  ? '0 0 14px rgba(242, 198, 109, 0.55)'
                  : '0 2px 6px rgba(0, 0, 0, 0.4)',
              }}
            />
          </div>

          {/* BACK FACE */}
          <div
            style={{
              ...weavePatternStyle,
              position: 'absolute',
              width: w,
              height: h,
              transform: `rotateY(180deg) translateZ(${halfD}px)`,
              borderRadius: '6px 6px 14px 14px',
              backgroundColor: '#0D1524',
              border: '1.5px solid rgba(142, 162, 255, 0.28)',
            }}
          />

          {/* RIGHT FACE */}
          <div
            style={{
              ...weavePatternStyle,
              position: 'absolute',
              width: d,
              height: h,
              left: (w - d) / 2,
              transform: `rotateY(90deg) translateZ(${halfW}px)`,
              borderRadius: '6px 6px 12px 12px',
              backgroundColor: '#0F1A2E',
              border: '1.5px solid rgba(142, 162, 255, 0.36)',
              boxShadow: 'inset 0 -16px 24px rgba(7, 11, 20, 0.65)',
            }}
          />

          {/* LEFT FACE */}
          <div
            style={{
              ...weavePatternStyle,
              position: 'absolute',
              width: d,
              height: h,
              left: (w - d) / 2,
              transform: `rotateY(-90deg) translateZ(${halfW}px)`,
              borderRadius: '6px 6px 12px 12px',
              backgroundColor: '#16243D',
              border: '1.5px solid rgba(126, 240, 212, 0.32)',
            }}
          />

          {/* BOTTOM FACE */}
          <div
            style={{
              position: 'absolute',
              width: w,
              height: d,
              top: (h - d) / 2,
              transform: `rotateX(-90deg) translateZ(${h / 2}px)`,
              backgroundColor: '#070B14',
              borderRadius: 12,
              border: '1px solid rgba(142, 162, 255, 0.2)',
            }}
          />

          {/* INTERIOR GLOW BASE (visible when lid opens) */}
          <div
            style={{
              position: 'absolute',
              width: w - 8,
              height: d - 8,
              left: 4,
              top: (h - (d - 8)) / 2,
              transform: `rotateX(90deg) translateZ(${h / 2 - 4}px)`,
              borderRadius: 10,
              background:
                isOpen
                  ? 'radial-gradient(circle, rgba(126, 240, 212, 0.85) 0%, rgba(142, 162, 255, 0.45) 55%, #0D1524 100%)'
                  : '#090F1B',
              boxShadow: isOpen ? 'inset 0 0 28px rgba(126, 240, 212, 0.65)' : 'none',
              transition: 'all 420ms ease',
            }}
          />

          {/* HINGED LID (pivots cleanly from back top edge) */}
          <div
            style={{
              position: 'absolute',
              width: w + 6,
              height: lidH,
              left: -3,
              top: -lidH + 4,
              transformStyle: 'preserve-3d',
              transformOrigin: `50% 100% -${halfD + 2}px`,
              transform: isOpen ? 'rotateX(62deg) translateY(-4px)' : 'rotateX(0deg)',
              transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Lid front rim */}
            <div
              style={{
                position: 'absolute',
                width: w + 6,
                height: lidH,
                transform: `translateZ(${halfD + 3}px)`,
                borderRadius: '10px 10px 4px 4px',
                background: 'linear-gradient(180deg, #98ABFF 0%, #6A85E8 55%, #4A66C2 100%)',
                border: '1px solid rgba(238, 242, 255, 0.36)',
                boxShadow: 'inset 0 2px 6px rgba(255,255,255,0.28)',
              }}
            />
            {/* Lid back rim */}
            <div
              style={{
                position: 'absolute',
                width: w + 6,
                height: lidH,
                transform: `rotateY(180deg) translateZ(${halfD + 3}px)`,
                borderRadius: '10px 10px 4px 4px',
                backgroundColor: '#3A4F96',
                border: '1px solid rgba(142, 162, 255, 0.3)',
              }}
            />
            {/* Lid right rim */}
            <div
              style={{
                position: 'absolute',
                width: d + 6,
                height: lidH,
                left: (w - d) / 2,
                transform: `rotateY(90deg) translateZ(${halfW + 3}px)`,
                borderRadius: '10px 10px 4px 4px',
                backgroundColor: '#566EC2',
              }}
            />
            {/* Lid left rim */}
            <div
              style={{
                position: 'absolute',
                width: d + 6,
                height: lidH,
                left: (w - d) / 2,
                transform: `rotateY(-90deg) translateZ(${halfW + 3}px)`,
                borderRadius: '10px 10px 4px 4px',
                backgroundColor: '#7E98F2',
              }}
            />
            {/* Lid TOP canopy face — cloud-soft gradient + woven crest */}
            <div
              style={{
                position: 'absolute',
                width: w + 6,
                height: d + 6,
                top: (lidH - (d + 6)) / 2,
                transform: `rotateX(90deg) translateZ(${lidH / 2}px)`,
                borderRadius: 12,
                background:
                  'linear-gradient(135deg, #A3B5FF 0%, #7EF0D4 58%, #8EA2FF 100%)',
                border: '1px solid rgba(238, 242, 255, 0.5)',
                boxShadow: 'inset 0 0 18px rgba(7, 11, 20, 0.16)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* Delicate arched handle on top of the lid */}
              <div
                style={{
                  width: Math.round(w * 0.28),
                  height: 7,
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, #E5B959, #F6DC99, #E5B959)',
                  boxShadow: '0 2px 6px rgba(7, 11, 20, 0.35)',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
