import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './SvgIcons';

const activeCloseHandlers = [];

function emitStyledSelectState() {
  if (typeof window === 'undefined') return;
  window.__closeActiveStyledSelect = () => {
    const top = activeCloseHandlers[activeCloseHandlers.length - 1];
    if (top) {
      top();
      return true;
    }
    return false;
  };
  window.dispatchEvent(new CustomEvent('styledselect-toggle', {
    detail: { count: activeCloseHandlers.length }
  }));
}

/**
 * Custom theme-aware select control replacing native HTML <select>.
 * Renders as a bottom sheet on phones and an anchored popover on laptops/tablets.
 */
export default function StyledSelect({
  value,
  onChange,
  options = [],
  deviceType,
  modalTitle,
  headerIcon,
  dir = 'ltr',
  leadingIcon = null,
  buttonStyle = {},
  wrapperStyle = {},
  title,
  ariaLabel,
  testId,
  align = 'left',
  minMenuWidth = 176
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState(null);

  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const listboxRef = useRef(null);
  const selectedOptionRef = useRef(null);
  const latestRef = useRef({});

  const isPhone = deviceType
    ? deviceType === 'phone'
    : (typeof window !== 'undefined' && window.innerWidth <= 640);

  const selectedIndex = options.findIndex(
    (opt) => opt.value === value || String(opt.value) === String(value)
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : (options[0] || { value: '', label: '' });

  const close = useCallback(() => {
    setIsOpen(false);
    setHoveredIndex(-1);
  }, []);

  const handleSelectOption = useCallback((opt) => {
    setIsOpen(false);
    setHoveredIndex(-1);
    if (onChange) {
      onChange(opt.value);
    }
  }, [onChange]);

  const handleToggle = useCallback((e) => {
    e.stopPropagation();
    if (!isOpen) {
      if (
        typeof document !== 'undefined' &&
        document.activeElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
      ) {
        document.activeElement.blur();
        try {
          window.AndroidBridge?.hideKeyboard?.();
        } catch (_) {}
      }
      setHoveredIndex(selectedIndex >= 0 ? selectedIndex : 0);
      setIsOpen(true);
    } else {
      close();
    }
  }, [isOpen, selectedIndex, close]);

  useLayoutEffect(() => {
    if (!isOpen || isPhone || !triggerRef.current || typeof window === 'undefined') {
      if (!isOpen) setMenuPos(null);
      return;
    }
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const estHeight = Math.min(288, options.length * 40 + 16);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUpward = spaceBelow < estHeight && spaceAbove > spaceBelow;
      const width = Math.min(window.innerWidth - 16, Math.max(rect.width, minMenuWidth));
      const rawLeft = (align === 'right' || dir === 'rtl') ? (rect.right - width) : rect.left;
      const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));
      const maxHeight = Math.min(288, Math.max(120, openUpward ? spaceAbove : spaceBelow));

      setMenuPos({
        left,
        width,
        maxHeight,
        openUpward,
        ...(openUpward
          ? { bottom: Math.max(8, window.innerHeight - rect.top + 6) }
          : { top: Math.max(8, rect.bottom + 6) })
      });
    };

    updatePosition();
  }, [isOpen, isPhone, options.length, minMenuWidth, align, dir]);

  latestRef.current = { options, hoveredIndex, selectedIndex, handleSelectOption, close };

  useEffect(() => {
    if (!isOpen) return;

    const handler = () => latestRef.current.close();
    activeCloseHandlers.push(handler);
    emitStyledSelectState();

    const onKeyDown = (e) => {
      const { options: opts, hoveredIndex: hIdx, selectedIndex: sIdx, handleSelectOption: selectOpt, close: closeFn } = latestRef.current;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeFn();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setHoveredIndex((prev) => (opts.length ? (prev + 1) % opts.length : -1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setHoveredIndex((prev) => (opts.length ? (prev <= 0 ? opts.length - 1 : prev - 1) : -1));
      } else if (e.key === 'Enter' || e.key === ' ') {
        const currentIdx = hIdx >= 0 ? hIdx : sIdx;
        if (currentIdx >= 0 && opts[currentIdx]) {
          e.preventDefault();
          e.stopPropagation();
          selectOpt(opts[currentIdx]);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);

    const openedAt = Date.now();
    const onResize = () => {
      if (!isPhone) latestRef.current.close();
    };
    const onScroll = (e) => {
      if (isPhone) return;
      if (Date.now() - openedAt < 140) return;
      if (menuRef.current && (e.target === menuRef.current || menuRef.current.contains(e.target))) {
        return;
      }
      if (
        e.target === document ||
        e.target === window ||
        (triggerRef.current && e.target instanceof Node && e.target.contains(triggerRef.current))
      ) {
        latestRef.current.close();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);

    const raf = typeof requestAnimationFrame !== 'undefined'
      ? requestAnimationFrame(() => {
          const listEl = isPhone ? listboxRef.current : menuRef.current;
          const optEl = selectedOptionRef.current;
          if (listEl && optEl) {
            const optTop = optEl.offsetTop;
            const optBottom = optTop + optEl.offsetHeight;
            if (isPhone || optTop < listEl.scrollTop || optBottom > listEl.scrollTop + listEl.clientHeight) {
              listEl.scrollTop = Math.max(0, optTop - (listEl.clientHeight - optEl.offsetHeight) / 2);
            }
          }
        })
      : null;

    return () => {
      if (raf !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(raf);
      }
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      const idx = activeCloseHandlers.lastIndexOf(handler);
      if (idx !== -1) {
        activeCloseHandlers.splice(idx, 1);
      }
      emitStyledSelectState();
    };
  }, [isOpen, isPhone, close]);

  const renderLeadingVisual = (opt, isTrigger = false) => {
    if (isTrigger && leadingIcon) {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
          {leadingIcon}
        </span>
      );
    }
    if (opt?.dotColor) {
      return (
        <span
          aria-hidden="true"
          style={{
            width: isTrigger ? '8px' : '9px',
            height: isTrigger ? '8px' : '9px',
            borderRadius: '999px',
            backgroundColor: opt.dotColor,
            flexShrink: 0
          }}
        />
      );
    }
    if (opt?.icon) {
      return (
        <span aria-hidden="true" style={{ fontSize: isTrigger ? '13px' : '15px', lineHeight: 1, flexShrink: 0 }}>
          {opt.icon}
        </span>
      );
    }
    return null;
  };

  return (
    <div style={{ display: 'inline-flex', minWidth: 0, ...wrapperStyle }}>
      <button
        ref={triggerRef}
        type="button"
        data-styled-select={testId || undefined}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel || modalTitle || title}
        title={title}
        dir={dir}
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleToggle}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          fontFamily: 'inherit',
          cursor: 'pointer',
          outline: 'none',
          minWidth: 0,
          textAlign: dir === 'rtl' ? 'right' : 'left',
          ...buttonStyle
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            minWidth: 0,
            overflow: 'hidden',
            flex: 1
          }}
        >
          {renderLeadingVisual(selectedOption, true)}
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {selectedOption?.label ?? ''}
          </span>
        </span>
        <Icon
          name="chevDown"
          size={13}
          style={{
            opacity: 0.65,
            transition: 'transform 0.16s ease',
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)'
          }}
        />
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(
        isPhone ? (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              close();
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 2500,
              backgroundColor: 'rgba(0, 0, 0, 0.56)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end'
            }}
          >
            <div
              ref={menuRef}
              data-styled-select-menu={testId || 'sheet'}
              dir={dir}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '540px',
                margin: '0 auto',
                background: 'var(--surface)',
                borderTop: '1px solid var(--border-strong, var(--border))',
                borderRadius: '22px 22px 0 0',
                boxShadow: '0 -12px 40px rgba(0, 0, 0, 0.45)',
                padding: '10px 14px calc(14px + var(--sab, 0px)) 14px',
                maxHeight: '72vh',
                display: 'flex',
                flexDirection: 'column',
                animation: 'styledSelectSheetIn 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
                color: 'var(--text)',
                fontFamily: 'inherit'
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: '38px',
                  height: '4px',
                  borderRadius: '999px',
                  background: 'var(--border-strong, var(--border))',
                  margin: '0 auto 12px auto',
                  flexShrink: 0
                }}
              />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '0 2px 10px 2px',
                  borderBottom: '1px solid var(--border)',
                  flexShrink: 0
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  {headerIcon && (
                    <Icon name={headerIcon} size={15} style={{ color: 'var(--primary)' }} />
                  )}
                  <span
                    style={{
                      fontSize: '14px',
                      fontWeight: 800,
                      color: 'var(--text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {modalTitle || 'Select Option'}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label="Close"
                  onClick={(e) => {
                    e.stopPropagation();
                    close();
                  }}
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '9px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>

              <div
                ref={listboxRef}
                role="listbox"
                aria-label={modalTitle || ariaLabel || title}
                style={{
                  position: 'relative',
                  overflowY: 'auto',
                  maxHeight: '58vh',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  paddingTop: '10px',
                  paddingBottom: '4px'
                }}
              >
                {options.map((opt, idx) => {
                  const isSelected = opt.value === value || String(opt.value) === String(value);
                  return (
                    <button
                      key={`${String(opt.value)}-${idx}`}
                      ref={isSelected ? selectedOptionRef : null}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectOption(opt);
                      }}
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        fontFamily: 'inherit',
                        fontSize: '14px',
                        fontWeight: isSelected ? 700 : 500,
                        cursor: 'pointer',
                        textAlign: dir === 'rtl' ? 'right' : 'left',
                        background: isSelected ? 'var(--tag-bg)' : 'var(--bg-subtle)',
                        border: isSelected ? '1px solid var(--primary)' : '1px solid var(--border)',
                        color: isSelected ? 'var(--tag-text, var(--text))' : (opt.color || 'var(--text)'),
                        transition: 'background 0.12s ease, border-color 0.12s ease'
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: 0,
                          flex: 1
                        }}
                      >
                        {renderLeadingVisual(opt, false)}
                        <span
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            minWidth: 0,
                            gap: '2px'
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {opt.label}
                          </span>
                          {opt.subtitle && (
                            <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>
                              {opt.subtitle}
                            </span>
                          )}
                        </span>
                      </span>

                      {isSelected && (
                        <span
                          aria-hidden="true"
                          style={{
                            width: '22px',
                            height: '22px',
                            borderRadius: '999px',
                            background: 'var(--primary)',
                            color: 'var(--bg)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          <Icon name="check" size={13} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              close();
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 2500,
              background: 'transparent'
            }}
          >
            <div
              ref={menuRef}
              role="listbox"
              aria-label={modalTitle || ariaLabel || title}
              data-styled-select-menu={testId || 'popover'}
              dir={dir}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: menuPos ? `${menuPos.left}px` : '-9999px',
                ...(menuPos?.openUpward
                  ? { bottom: `${menuPos.bottom}px` }
                  : { top: `${menuPos?.top ?? 0}px` }),
                width: menuPos ? `${menuPos.width}px` : 'auto',
                maxHeight: menuPos ? `${menuPos.maxHeight}px` : '288px',
                transformOrigin: menuPos?.openUpward ? 'bottom center' : 'top center',
                background: 'var(--surface)',
                border: '1px solid var(--border-strong, var(--border))',
                borderRadius: '14px',
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.34)',
                padding: '6px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
                animation: 'styledSelectPopIn 0.13s ease-out',
                color: 'var(--text)',
                fontFamily: 'inherit'
              }}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value || String(opt.value) === String(value);
                const isHovered = hoveredIndex === idx;
                return (
                  <button
                    key={`${String(opt.value)}-${idx}`}
                    ref={isSelected ? selectedOptionRef : null}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onMouseLeave={() => setHoveredIndex(-1)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectOption(opt);
                    }}
                    style={{
                      width: '100%',
                      minHeight: '34px',
                      padding: '7px 10px',
                      borderRadius: '9px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontFamily: 'inherit',
                      fontSize: '12.5px',
                      fontWeight: isSelected ? 700 : 500,
                      cursor: 'pointer',
                      textAlign: dir === 'rtl' ? 'right' : 'left',
                      background: isSelected ? 'var(--tag-bg)' : (isHovered ? 'var(--bg-subtle)' : 'transparent'),
                      border: isSelected ? '1px solid var(--primary)' : '1px solid transparent',
                      color: isSelected ? 'var(--tag-text, var(--text))' : (opt.color || 'var(--text)'),
                      transition: 'background 0.1s ease, border-color 0.1s ease'
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        minWidth: 0,
                        flex: 1
                      }}
                    >
                      {renderLeadingVisual(opt, false)}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {opt.label}
                      </span>
                    </span>

                    {isSelected && (
                      <Icon name="check" size={13} style={{ color: 'var(--primary)' }} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ),
        document.body
      )}
    </div>
  );
}
