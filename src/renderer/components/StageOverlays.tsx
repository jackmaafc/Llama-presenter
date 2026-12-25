import React from 'react';
import {
  filterOverlaysForOutput,
  hexToRgba,
  interpolateTokens,
  type ActiveMessageState,
  type ActivePropState,
  type PropPosition,
  type TokenContext,
} from '@shared/messagesProps';
import type { OutputCategory } from '@shared/types';

interface StageOverlaysProps {
  category: OutputCategory;
  activeMessages: ActiveMessageState[];
  activeProps: ActivePropState[];
  showMessages: boolean;
  showProps: boolean;
  tokenContext: TokenContext;
  compact?: boolean;
}

const PROP_POSITION_STYLE: Record<PropPosition, React.CSSProperties> = {
  'top-left': { top: '4%', left: '3%' },
  'top-right': { top: '4%', right: '3%' },
  'bottom-left': { bottom: '4%', left: '3%' },
  'bottom-right': { bottom: '4%', right: '3%' },
  center: { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' },
  'bottom-bar': { bottom: 0, left: 0, right: 0, borderRadius: 0, textAlign: 'center' },
};

const MSG_POSITION_STYLE = {
  top: { top: '6%', left: '50%', transform: 'translateX(-50%)' },
  center: { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' },
  bottom: { bottom: '7%', left: '50%', transform: 'translateX(-50%)' },
} as const;

export const StageOverlays: React.FC<StageOverlaysProps> = ({
  category,
  activeMessages,
  activeProps,
  showMessages,
  showProps,
  tokenContext,
  compact = false,
}) => {
  const nowMs = tokenContext.nowMs ?? Date.now();
  const visibleMessages = showMessages
    ? filterOverlaysForOutput(activeMessages, category, nowMs)
    : [];
  const visibleProps = showProps
    ? filterOverlaysForOutput(activeProps, category, nowMs)
    : [];

  if (visibleMessages.length === 0 && visibleProps.length === 0) return null;

  return (
    <div className="cd-overlays-layer" aria-live="polite">
      {visibleProps.map((prop) => {
        const text = interpolateTokens(prop.text, tokenContext);
        if (!text) return null;
        const posStyle = PROP_POSITION_STYLE[prop.position] || PROP_POSITION_STYLE['bottom-right'];
        const basePx = compact ? 9 : 22;
        return (
          <div
            key={prop.instanceId}
            className={`cd-prop-pill ${prop.position === 'bottom-bar' ? 'is-bar' : ''}`}
            style={{
              ...posStyle,
              color: prop.textColor,
              backgroundColor: hexToRgba(prop.bgColor, prop.bgOpacity),
              fontSize: `${Math.max(8, Math.round(basePx * prop.fontScale))}px`,
              padding: compact
                ? prop.position === 'bottom-bar' ? '3px 8px' : '2px 6px'
                : prop.position === 'bottom-bar' ? '14px 28px' : '10px 20px',
            }}
          >
            {text}
          </div>
        );
      })}

      {visibleMessages.map((msg) => {
        const text = interpolateTokens(msg.text, tokenContext);
        if (!text) return null;
        const posStyle = MSG_POSITION_STYLE[msg.position] || MSG_POSITION_STYLE.bottom;
        const basePx = compact ? 10 : 28;
        return (
          <div
            key={msg.instanceId}
            className="cd-message-banner"
            style={{
              ...posStyle,
              color: msg.textColor,
              backgroundColor: hexToRgba(msg.bgColor, msg.bgOpacity),
              fontSize: `${Math.max(8, Math.round(basePx * msg.fontScale))}px`,
              padding: compact ? '3px 10px' : '14px 32px',
              maxWidth: compact ? '90%' : '86%',
            }}
          >
            {text}
          </div>
        );
      })}
    </div>
  );
};
