import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

interface CursorPosition {
  x: number;
  y: number;
}

interface CursorState {
  position: CursorPosition;
  isClicking: boolean;
  isTyping: boolean;
  isVisible: boolean;
}

interface PhantomCursorContextType {
  state: CursorState;
  moveTo: (targetId: string, options?: { offsetX?: number; offsetY?: number }) => Promise<void>;
  click: () => Promise<void>;
  typeText: (text: string, inputId?: string) => Promise<void>;
  show: () => void;
  hide: () => void;
  reset: () => void;
}

const PhantomCursorContext = createContext<PhantomCursorContextType | null>(null);

export const usePhantomCursor = () => {
  const context = useContext(PhantomCursorContext);
  if (!context) {
    throw new Error('usePhantomCursor must be used within a PhantomCursorProvider');
  }
  return context;
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const easeInOutCubic = (t: number): number => {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

export const PhantomCursorProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<CursorState>({
    position: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
    isClicking: false,
    isTyping: false,
    isVisible: false,
  });

  const animationRef = useRef<number | null>(null);
  const isMovingRef = useRef(false);

  const animateToPosition = useCallback((
    startPos: CursorPosition,
    endPos: CursorPosition,
    duration: number = 800
  ): Promise<void> => {
    return new Promise((resolve) => {
      const startTime = performance.now();
      
      const animate = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easedProgress = easeInOutCubic(progress);
        
        const x = startPos.x + (endPos.x - startPos.x) * easedProgress;
        const y = startPos.y + (endPos.y - startPos.y) * easedProgress;
        
        setState(prev => ({
          ...prev,
          position: { x, y },
        }));
        
        if (progress < 1) {
          animationRef.current = requestAnimationFrame(animate);
        } else {
          isMovingRef.current = false;
          resolve();
        }
      };
      
      isMovingRef.current = true;
      animationRef.current = requestAnimationFrame(animate);
    });
  }, []);

  const moveTo = useCallback(async (
    targetId: string,
    options: { offsetX?: number; offsetY?: number } = {}
  ): Promise<void> => {
    const element = document.querySelector(`[data-testid="${targetId}"]`) as HTMLElement;
    if (!element) {
      console.warn(`[PhantomCursor] Element with data-testid="${targetId}" not found`);
      return;
    }
    
    const rect = element.getBoundingClientRect();
    const offsetX = options.offsetX ?? rect.width / 2;
    const offsetY = options.offsetY ?? rect.height / 2;
    
    const targetPos: CursorPosition = {
      x: rect.left + offsetX,
      y: rect.top + offsetY,
    };
    
    const duration = 600 + Math.random() * 400;
    
    await animateToPosition(state.position, targetPos, duration);
    
    await sleep(150 + Math.random() * 100);
  }, [state.position, animateToPosition]);

  const click = useCallback(async (): Promise<void> => {
    setState(prev => ({ ...prev, isClicking: true }));
    await sleep(80);
    setState(prev => ({ ...prev, isClicking: false }));
    await sleep(50);
  }, []);

  const typeText = useCallback(async (text: string, inputId?: string): Promise<void> => {
    setState(prev => ({ ...prev, isTyping: true }));
    
    const input = inputId 
      ? document.querySelector(`[data-testid="${inputId}"]`) as HTMLInputElement
      : null;
    
    for (const char of text) {
      if (input) {
        const currentValue = input.value || '';
        input.value = currentValue + char;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await sleep(50 + Math.random() * 100);
    }
    
    setState(prev => ({ ...prev, isTyping: false }));
  }, []);

  const show = useCallback(() => {
    setState(prev => ({ ...prev, isVisible: true }));
  }, []);

  const hide = useCallback(() => {
    setState(prev => ({ ...prev, isVisible: false }));
  }, []);

  const reset = useCallback(() => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }
    isMovingRef.current = false;
    setState({
      position: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      isClicking: false,
      isTyping: false,
      isVisible: false,
    });
  }, []);

  return (
    <PhantomCursorContext.Provider value={{ state, moveTo, click, typeText, show, hide, reset }}>
      {children}
      <PhantomCursor state={state} />
    </PhantomCursorContext.Provider>
  );
};

const PhantomCursor: React.FC<{ state: CursorState }> = ({ state }) => {
  if (!state.isVisible) return null;
  
  return (
    <>
      <style>{`
        @keyframes cursor-appear {
          0% { opacity: 0; transform: scale(0.5); }
          100% { opacity: 1; transform: scale(1); }
        }
        
        @keyframes cursor-breathe {
          0%, 100% { transform: translate(-50%, -50%) scale(1); }
          50% { transform: translate(-50%, -50%) scale(1.05); }
        }
        
        @keyframes ripple {
          0% { transform: translate(-50%, -50%) scale(0); opacity: 0.6; }
          100% { transform: translate(-50%, -50%) scale(3); opacity: 0; }
        }
        
        @keyframes typing-indicator {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 1; }
        }
        
        .phantom-cursor {
          position: fixed;
          top: 0;
          left: 0;
          z-index: 99999;
          pointer-events: none;
          animation: cursor-appear 0.3s ease-out forwards;
        }
        
        .phantom-cursor.idle {
          animation: cursor-breathe 2s ease-in-out infinite;
        }
        
        .cursor-ripple {
          position: absolute;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(34, 211, 238, 0.8) 0%, transparent 70%);
          animation: ripple 0.4s ease-out forwards;
        }
        
        .cursor-typing {
          position: absolute;
          bottom: -8px;
          left: 12px;
          display: flex;
          gap: 3px;
        }
        
        .cursor-typing span {
          width: 4px;
          height: 4px;
          background: #22d3ee;
          border-radius: 50%;
          animation: typing-indicator 0.6s ease-in-out infinite;
        }
        
        .cursor-typing span:nth-child(2) { animation-delay: 0.2s; }
        .cursor-typing span:nth-child(3) { animation-delay: 0.4s; }
      `}</style>
      
      <div
        className={`phantom-cursor ${!state.isClicking && !state.isTyping ? 'idle' : ''}`}
        style={{
          transform: `translate(${state.position.x}px, ${state.position.y}px)`,
        }}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{
            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5)) drop-shadow(0 0 8px rgba(34,211,238,0.3))',
          }}
        >
          <path
            d="M5.5 3.21V20.8c0 .45.54.67.85.35l4.86-4.86a.5.5 0 0 1 .35-.15h6.87c.48 0 .72-.58.38-.92L6.38 2.79a.5.5 0 0 0-.88.42z"
            fill="white"
            stroke="#1a1a1a"
            strokeWidth="1.5"
          />
        </svg>
        
        {state.isClicking && (
          <div className="cursor-ripple" />
        )}
        
        {state.isTyping && (
          <div className="cursor-typing">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </>
  );
};

export default PhantomCursor;
