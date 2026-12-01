import React, { useRef, useEffect } from 'react';

export default function AudioVisualizer({
  analyserNode,
  isActive = false,
  state = 'idle',
  width = 400,
  height = 80,
}) {
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let bufferLength = 64;
    let dataArray = new Uint8Array(bufferLength);

    if (analyserNode) {
      analyserNode.fftSize = 128;
      bufferLength = analyserNode.frequencyBinCount;
      dataArray = new Uint8Array(bufferLength);
    }

    const render = () => {
      animationFrameRef.current = requestAnimationFrame(render);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (analyserNode && isActive) {
        analyserNode.getByteFrequencyData(dataArray);
      } else {
        // Subtle breathing baseline when idle
        for (let i = 0; i < bufferLength; i++) {
          dataArray[i] = Math.sin(Date.now() / 400 + i) * 8 + 12;
        }
      }

      const barWidth = (canvas.width / bufferLength) * 2.2;
      let x = 0;

      // Color scheme based on state
      let primaryColor = '#315E91'; // Navy/Blue
      let accentColor = '#C49A52'; // Nyaya Gold

      if (state === 'user_speaking' || state === 'recording') {
        primaryColor = '#10B981'; // Emerald
        accentColor = '#34D399';
      } else if (state === 'ai_speaking' || state === 'speaking') {
        primaryColor = '#C49A52'; // Gold
        accentColor = '#F59E0B';
      } else if (state === 'transcribing') {
        primaryColor = '#9333EA'; // Purple
        accentColor = '#C084FC';
      } else if (state === 'interrupted') {
        primaryColor = '#EF4444'; // Red
        accentColor = '#F87171';
      }

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = Math.max(4, (dataArray[i] / 255.0) * (canvas.height * 0.85));

        const gradient = ctx.createLinearGradient(0, canvas.height - barHeight, 0, canvas.height);
        gradient.addColorStop(0, accentColor);
        gradient.addColorStop(1, primaryColor);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(x, canvas.height / 2 - barHeight / 2, barWidth - 2, barHeight, 3);
        ctx.fill();

        x += barWidth;
      }
    };

    render();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [analyserNode, isActive, state]);

  return (
    <div className="flex justify-center items-center py-2">
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="w-full max-w-md h-20 rounded-xl"
      />
    </div>
  );
}
