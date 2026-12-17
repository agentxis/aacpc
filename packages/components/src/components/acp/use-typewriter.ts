import { useEffect, useRef, useState } from "react";

/**
 * Reveals text at a readable pace even when the agent delivers a long answer
 * in a single chunk. The interval keeps running while the message is live, so
 * appended chunks continue from the current cursor instead of restarting.
 */
export function useTypewriter(text: string, animate: boolean) {
  const [visible, setVisible] = useState(() => (animate ? 0 : text.length));
  const visibleRef = useRef(visible);
  const textRef = useRef(text);

  textRef.current = text;

  useEffect(() => {
    if (!animate) {
      visibleRef.current = text.length;
      setVisible(text.length);
      return;
    }
    if (visibleRef.current > text.length) {
      visibleRef.current = text.length;
      setVisible(text.length);
    }
  }, [animate, text]);

  useEffect(() => {
    if (!animate) return;
    const timer = setInterval(() => {
      const target = textRef.current.length;
      if (visibleRef.current >= target) return;
      // Finish a long answer in roughly 3 seconds at 32ms per tick (90 ticks).
      const step = Math.max(1, Math.ceil(target / 90));
      const next = Math.min(target, visibleRef.current + step);
      visibleRef.current = next;
      setVisible(next);
    }, 32);
    return () => clearInterval(timer);
  }, [animate]);

  return {
    text: text.slice(0, visible),
    typing: visible < text.length,
  };
}
