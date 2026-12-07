"use client";

import { useEffect, useRef } from "react";

interface FestiveEffectsProps {
  confettiTrigger: number;
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  opacity: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  alpha: number;
}

const CONFETTI_COLORS = ["#facc15", "#ef4444", "#22c55e", "#ffffff", "#fde047"];

export function FestiveEffects({ confettiTrigger }: FestiveEffectsProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiRef = useRef<ConfettiPiece[]>([]);

  // Spawn celebratory confetti whenever confettiTrigger increments
  useEffect(() => {
    if (confettiTrigger === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const w = canvas.width;
    const h = canvas.height;
    const newPieces: ConfettiPiece[] = [];

    for (let i = 0; i < 95; i++) {
      const fromLeft = i % 2 === 0;
      newPieces.push({
        x: fromLeft ? w * 0.25 + Math.random() * w * 0.15 : w * 0.6 + Math.random() * w * 0.15,
        y: h * 0.52,
        vx: (Math.random() - 0.5) * 12,
        vy: -Math.random() * 11 - 4,
        size: Math.random() * 7 + 5,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.25,
        alpha: 1,
      });
    }

    confettiRef.current.push(...newPieces);
  }, [confettiTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const flakes: Snowflake[] = Array.from({ length: 42 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 2.2 + 0.8,
      speedY: Math.random() * 0.65 + 0.25,
      speedX: (Math.random() - 0.5) * 0.35,
      opacity: Math.random() * 0.45 + 0.15,
    }));

    let animId = 0;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Gentle Christmas snowfall
      for (const f of flakes) {
        f.y += f.speedY;
        f.x += f.speedX;
        if (f.y > canvas.height + 5) {
          f.y = -5;
          f.x = Math.random() * canvas.width;
        }
        if (f.x > canvas.width + 5) f.x = -5;
        if (f.x < -5) f.x = canvas.width + 5;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.fill();
      }

      // Confetti pieces
      const activeConfetti: ConfettiPiece[] = [];
      for (const p of confettiRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28; // gravity
        p.vx *= 0.99;
        p.rotation += p.rotationSpeed;
        p.alpha -= 0.0085;

        if (p.alpha > 0.02 && p.y < canvas.height + 40) {
          activeConfetti.push(p);
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.55);
          ctx.restore();
        }
      }
      confettiRef.current = activeConfetti;

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-20"
      aria-hidden="true"
    />
  );
}
