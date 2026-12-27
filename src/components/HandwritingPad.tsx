import { useEffect, useRef, useState } from 'react';
import { Eraser, Eye, EyeOff, Undo2 } from 'lucide-react';

interface HandwritingPadProps {
  targetChar: string;
  hintZhuyin?: string;
  strokeTip?: string;
  size?: number;
  defaultShowOverlay?: boolean;
  /** 盲寫未揭曉前隱藏「疊加紅字」開關，避免提前破題 */
  hideOverlayToggle?: boolean;
}

interface Stroke {
  points: Array<{ x: number; y: number }>;
  width: number;
}

export function HandwritingPad({
  targetChar,
  hintZhuyin,
  strokeTip,
  size = 240,
  defaultShowOverlay = false,
  hideOverlayToggle = false,
}: HandwritingPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [showOverlay, setShowOverlay] = useState(defaultShowOverlay);
  const [penSize, setPenSize] = useState<number>(6);

  // 換新字才清空畫布，避免揭曉紅字比對時把學生剛寫的筆畫擦掉
  useEffect(() => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    setShowOverlay(defaultShowOverlay);
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetChar]);

  // 外部切換紅字疊圖開關（例如盲寫揭曉正解）時保留學生已寫的筆畫
  useEffect(() => {
    setShowOverlay(defaultShowOverlay);
  }, [defaultShowOverlay]);

  const redraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const targetPx = Math.round(size * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // 畫九宮格虛線底格
    ctx.save();
    ctx.strokeStyle = 'rgba(200, 75, 49, 0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    [size / 3, (size * 2) / 3].forEach((pos) => {
      ctx.beginPath();
      ctx.moveTo(pos, 4);
      ctx.lineTo(pos, size - 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, pos);
      ctx.lineTo(size - 4, pos);
      ctx.stroke();
    });
    // 十字中心輔助線
    ctx.strokeStyle = 'rgba(200, 75, 49, 0.32)';
    ctx.beginPath();
    ctx.moveTo(size / 2, 4);
    ctx.lineTo(size / 2, size - 4);
    ctx.moveTo(4, size / 2);
    ctx.lineTo(size - 4, size / 2);
    ctx.stroke();
    ctx.restore();

    // 繪製學生所有筆畫（墨青藍原子筆感）
    ctx.save();
    ctx.strokeStyle = '#15263d';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokesRef.current) {
      if (s.points.length === 0) continue;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      if (s.points.length === 1) {
        ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
      } else {
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  useEffect(() => {
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * size,
      y: ((e.clientY - rect.top) / rect.height) * size,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    const stroke: Stroke = { points: [pt], width: penSize };
    activeStrokeRef.current = stroke;
    strokesRef.current.push(stroke);
    setStrokeCount(strokesRef.current.length);
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const pt = getPoint(e);
    activeStrokeRef.current.points.push(pt);
    redraw();
  };

  const handlePointerUp = () => {
    activeStrokeRef.current = null;
  };

  const handleUndo = () => {
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redraw();
  };

  const handleClear = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    redraw();
  };

  return (
    <div className="inline-flex flex-col items-center gap-3 p-4 rounded-2xl bg-[#fbf8f1] border-2 border-[#e5dcc9]">
      <div className="flex items-center justify-between w-full gap-2 text-xs font-bold text-[#1e3a5f]">
        <span>✍️ 九宮格手寫默寫練字{hintZhuyin ? `（${hintZhuyin}）` : ''}</span>
        <span className="text-slate-500">已寫 {strokeCount} 畫</span>
      </div>

      <div
        className="relative rounded-2xl bg-white border-2 border-[#c84b31]/55 shadow-inner overflow-hidden select-none"
        style={{ width: size, height: size }}
      >
        {/* 紅字標準標楷體比對疊層 */}
        {showOverlay && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center font-kai text-[#c84b31]/38 select-none"
            style={{ fontSize: Math.round(size * 0.76), lineHeight: 1 }}
          >
            {targetChar}
          </div>
        )}

        <canvas
          ref={canvasRef}
          style={{ width: size, height: size, touchAction: 'none' }}
          className="block cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {!hideOverlayToggle && (
          <button
            type="button"
            onClick={() => setShowOverlay((v) => !v)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border transition ${
              showOverlay
                ? 'bg-[#c84b31] text-white border-[#c84b31]'
                : 'bg-white text-[#c84b31] border-[#c84b31] hover:bg-[#fdf0ec]'
            }`}
          >
            {showOverlay ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showOverlay ? '隱藏紅字對照' : '疊加紅字標準字比對'}
          </button>
        )}

        <button
          type="button"
          disabled={strokeCount === 0}
          onClick={handleUndo}
          className="px-3 py-1.5 rounded-full bg-white border border-[#d6c9b2] text-xs font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" /> 復原
        </button>

        <button
          type="button"
          disabled={strokeCount === 0}
          onClick={handleClear}
          className="px-3 py-1.5 rounded-full bg-white border border-[#d6c9b2] text-xs font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
        >
          <Eraser className="w-3.5 h-3.5" /> 重寫
        </button>

        <button
          type="button"
          onClick={() => setPenSize((p) => (p === 6 ? 9 : 6))}
          className="px-2.5 py-1.5 rounded-full bg-[#f3ede0] text-[11px] font-bold text-[#1e3a5f] cursor-pointer"
        >
          筆粗：{penSize === 6 ? '細' : '粗'}
        </button>
      </div>

      {showOverlay && strokeTip && (
        <div className="text-xs font-bold text-[#c84b31] text-center max-w-[260px]">
          🔍 {strokeTip}
        </div>
      )}
    </div>
  );
}
