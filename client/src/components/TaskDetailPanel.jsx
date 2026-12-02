import React, { useState, useEffect, useRef } from 'react';
import { Icon } from './SvgIcons';
import { normalizeListIcon, hasPersianChar, detectBidiDirection, isTodoPinnedInContext, isTodoInMyDay } from '../syncEngine';
import { formatCalendarDate, getLogicalDateStr, getStoredDayStartHour } from '../utils/calendar';
import CalendarPickerModal from './CalendarPickerModal';
import StyledSelect from './StyledSelect';

export default function TaskDetailPanel({
  calendarType = 'gregorian',
  todo,
  lists = [],
  deviceType = 'laptop',
  panelWidth = 350,
  isOverlay = false,
  todayStr,
  syncEngine,
  currentPinContext = 'today',
  isPinnedInCurrentContext = false,
  onTogglePin = null,
  onOpenCanvas,
  onToggleTodo = null,
  onDeleteTodo,
  onClose
}) {
  const [titleText, setTitleText] = useState(todo?.title || '');
  const [notesText, setNotesText] = useState(todo?.notes || '');
  const [newStepText, setNewStepText] = useState('');
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [recurrenceIntervalDraft, setRecurrenceIntervalDraft] = useState(String(todo?.recurrenceInterval || 1));

  const titleInputRef = useRef(null);
  const notesInputRef = useRef(null);
  const stepInputRef = useRef(null);
  const isInlineNote = Boolean(todo && (todo.isInlineHandwriting || (todo.handwriting && (!todo.title || todo.title === 'Handwritten task' || todo.title.trim() === ''))));

  const draftRef = useRef({
    id: todo?.id || null,
    titleText: todo?.title || '',
    notesText: todo?.notes || '',
    savedTitle: todo?.title || '',
    savedNotes: todo?.notes || '',
    isInlineNote,
    titleDirty: false,
    notesDirty: false
  });

  // Only refresh saved server metadata during render when bound to the SAME todo ID;
  // NEVER bind a new todo.id to previous state during render!
  if (todo && draftRef.current && draftRef.current.id === todo.id) {
    draftRef.current.savedTitle = todo.title || '';
    draftRef.current.savedNotes = todo.notes || '';
    draftRef.current.isInlineNote = isInlineNote;
  }

  const handleTitleChange = (val) => {
    setTitleText(val);
    if (todo && draftRef.current && draftRef.current.id === todo.id) {
      draftRef.current.titleText = val;
      draftRef.current.titleDirty = true;
    }
  };

  const handleNotesChange = (val) => {
    setNotesText(val);
    if (todo && draftRef.current && draftRef.current.id === todo.id) {
      draftRef.current.notesText = val;
      draftRef.current.notesDirty = true;
    }
  };

  const flushDrafts = (expectedId = null) => {
    const d = draftRef.current;
    if (!d || !d.id) return;
    if (expectedId && d.id !== expectedId) return;
    const patch = {};
    if (d.titleDirty) {
      const trimmedTitle = d.titleText.trim();
      if (d.isInlineNote) {
        const normalizedSaved = d.savedTitle === 'Handwritten task' ? '' : d.savedTitle;
        if (trimmedTitle !== normalizedSaved) {
          patch.title = trimmedTitle;
        }
      } else if (trimmedTitle && trimmedTitle !== d.savedTitle) {
        patch.title = trimmedTitle;
      }
    }
    if (d.notesDirty && d.notesText !== d.savedNotes) {
      patch.notes = d.notesText;
    }
    d.titleDirty = false;
    d.notesDirty = false;
    if (Object.keys(patch).length > 0) {
      syncEngine.updateTodo(d.id, patch);
      if ('title' in patch) d.savedTitle = patch.title;
      if ('notes' in patch) d.savedNotes = patch.notes;
    }
  };

  // Reset per-task drafts when switching to a different todo, flushing ONLY dirty drafts of the previous ID
  useEffect(() => {
    const currentId = todo?.id || null;
    if (draftRef.current && draftRef.current.id && draftRef.current.id !== currentId) {
      flushDrafts(draftRef.current.id);
    }
    draftRef.current = {
      id: currentId,
      titleText: todo?.title || '',
      notesText: todo?.notes || '',
      savedTitle: todo?.title || '',
      savedNotes: todo?.notes || '',
      isInlineNote,
      titleDirty: false,
      notesDirty: false
    };
    setTitleText(todo?.title || '');
    setNotesText(todo?.notes || '');
    setNewStepText('');
    setShowCalendarModal(false);
    setRecurrenceIntervalDraft(String(todo?.recurrenceInterval || 1));
    return () => {
      if (currentId) {
        flushDrafts(currentId);
      }
    };
  }, [todo?.id]);

  // Sync external title updates only when user is not actively typing or holding dirty edits
  useEffect(() => {
    if (document.activeElement !== titleInputRef.current && !draftRef.current?.titleDirty) {
      const nextTitle = todo?.title || '';
      setTitleText(nextTitle);
      if (draftRef.current && draftRef.current.id === todo?.id) {
        draftRef.current.titleText = nextTitle;
      }
    }
  }, [todo?.title]);

  // Sync external notes updates only when user is not actively typing or holding dirty edits
  useEffect(() => {
    if (document.activeElement !== notesInputRef.current && !draftRef.current?.notesDirty) {
      const nextNotes = todo?.notes || '';
      setNotesText(nextNotes);
      if (draftRef.current && draftRef.current.id === todo?.id) {
        draftRef.current.notesText = nextNotes;
      }
    }
  }, [todo?.notes]);

  useEffect(() => {
    setRecurrenceIntervalDraft(String(todo?.recurrenceInterval || 1));
  }, [todo?.recurrenceInterval]);

  if (!todo) return null;

  const steps = Array.isArray(todo.steps) ? todo.steps : [];
  const doneStepsCount = steps.filter(s => s.completed).length;

  const handleClose = () => {
    flushDrafts(todo.id);
    onClose();
  };

  const commitTitle = () => {
    if (draftRef.current && draftRef.current.id === todo.id) {
      draftRef.current.titleDirty = false;
    }
    const trimmed = titleText.trim();
    if (isInlineNote) {
      const normalizedSaved = todo.title === 'Handwritten task' ? '' : (todo.title || '');
      if (trimmed !== normalizedSaved) {
        syncEngine.updateTodo(todo.id, { title: trimmed });
        if (draftRef.current && draftRef.current.id === todo.id) {
          draftRef.current.savedTitle = trimmed;
          draftRef.current.titleText = trimmed;
        }
      }
      return;
    }
    if (trimmed && trimmed !== todo.title) {
      syncEngine.updateTodo(todo.id, { title: trimmed });
      if (draftRef.current && draftRef.current.id === todo.id) {
        draftRef.current.savedTitle = trimmed;
        draftRef.current.titleText = trimmed;
      }
    } else if (!trimmed) {
      setTitleText(todo.title);
      if (draftRef.current && draftRef.current.id === todo.id) {
        draftRef.current.titleText = todo.title || '';
      }
    }
  };

  const commitNotes = () => {
    if (draftRef.current && draftRef.current.id === todo.id) {
      draftRef.current.notesDirty = false;
    }
    if (notesText !== (todo.notes || '')) {
      syncEngine.updateTodo(todo.id, { notes: notesText });
      if (draftRef.current && draftRef.current.id === todo.id) {
        draftRef.current.savedNotes = notesText;
        draftRef.current.notesText = notesText;
      }
    }
  };

  const handleAddStep = (e) => {
    e.preventDefault();
    if (!newStepText.trim()) return;
    syncEngine.addStep(todo.id, newStepText.trim());
    setNewStepText('');
    if (deviceType === 'phone') {
      stepInputRef.current?.blur();
      try { window.AndroidBridge?.hideKeyboard?.(); } catch (_) {}
    }
  };

  const setQuickDate = (offsetDays) => {
    if (offsetDays === null) {
      syncEngine.updateTodo(todo.id, { dueDate: null });
      return;
    }
    const baseToday = todayStr || getLogicalDateStr(new Date(), getStoredDayStartHour());
    const [by, bm, bd] = baseToday.split('-').map(Number);
    const d = new Date(by, bm - 1, bd + offsetDays);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    syncEngine.updateTodo(todo.id, { dueDate: iso });
  };

  const panelContent = (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        width: deviceType === 'phone' ? '100%' : isOverlay ? `min(${panelWidth}px, 92vw)` : `${panelWidth}px`,
        maxWidth: '100%',
        maxHeight: deviceType === 'phone' ? '86vh' : '100%',
        height: deviceType === 'phone' ? 'auto' : '100%',
        backgroundColor: 'var(--surface)',
        borderLeft: deviceType === 'phone' ? 'none' : '1px solid var(--border)',
        borderTop: deviceType === 'phone' ? '1px solid var(--border)' : 'none',
        borderRadius: deviceType === 'phone' ? '22px 22px 0 0' : '0',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        flexShrink: 0,
        boxShadow: deviceType === 'phone'
          ? '0 -12px 40px rgba(0,0,0,0.45)'
          : isOverlay
          ? '-12px 0 36px rgba(0,0,0,0.45)'
          : 'none'
      }}
    >
      {/* Top Bar */}
      <div style={{
        padding: '14px 16px',
        borderBottom: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'var(--bg-subtle)'
      }}>
        <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
          Task Details
        </span>
        <button
          onClick={handleClose}
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer'
          }}
          title="Close details (Esc)"
        >
          <Icon name="x" size={14} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px'
      }}>
        {/* Title & Completion Box */}
        <div style={{
          padding: '12px',
          borderRadius: '12px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '10px'
        }}>
          <button
            onClick={() => (onToggleTodo ? onToggleTodo(todo) : syncEngine.toggleTodo(todo.id))}
            style={{
              width: '22px',
              height: '22px',
              minWidth: '22px',
              borderRadius: '50%',
              border: todo.completed ? 'none' : '2px solid var(--text-muted)',
              background: todo.completed ? '#10b981' : 'transparent',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              marginTop: '3px'
            }}
          >
            {todo.completed && <Icon name="check" size={13} />}
          </button>

          {isInlineNote && todo.handwriting ? (
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div
                onClick={() => onOpenCanvas(todo.id, todo.handwriting)}
                title="Tap to edit handwriting"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: '38px',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--tag-bg)'
                }}
              >
                <img
                  src={todo.handwriting}
                  alt="Handwritten note"
                  style={{
                    maxHeight: '44px',
                    maxWidth: '100%',
                    objectFit: 'contain',
                    filter: document.body.getAttribute('data-theme')?.match(/minimal|editorial|matcha|sakura/) ? 'none' : 'invert(1) brightness(1.25)'
                  }}
                />
              </div>
              <input
                ref={titleInputRef}
                type="text"
                placeholder="Optional text title / transcription..."
                value={titleText === 'Handwritten task' ? '' : titleText}
                onChange={(e) => handleTitleChange(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.target.blur();
                  }
                }}
                dir={detectBidiDirection(titleText)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px dashed var(--border)',
                  color: 'var(--text-muted)',
                  fontSize: '13px',
                  outline: 'none',
                  padding: '2px 0'
                }}
              />
            </div>
          ) : (
            <input
              ref={titleInputRef}
              type="text"
              value={titleText}
              onChange={(e) => handleTitleChange(e.target.value)}
              onBlur={commitTitle}
              dir={detectBidiDirection(titleText)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.target.blur();
                }
              }}
              style={{
                flex: 1,
                minWidth: 0,
                width: '100%',
                background: 'transparent',
                border: 'none',
                color: todo.completed ? 'var(--text-muted)' : 'var(--text)',
                textDecoration: todo.completed ? 'line-through' : 'none',
                fontSize: '16px',
                fontWeight: 700,
                outline: 'none',
                lineHeight: 1.35,
                textAlign: detectBidiDirection(titleText) === 'rtl' ? 'right' : 'left'
              }}
            />
          )}
        </div>

        {/* Quick Toggles: My Day & Pin to Top */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {(() => {
            const inMyDayToday = isTodoInMyDay(todo, todayStr);
            return (
              <button
                type="button"
                onClick={() => syncEngine.toggleTodoInMyDay(todo.id, todayStr)}
                style={{
                  padding: '10px 12px',
                  borderRadius: '12px',
                  border: inMyDayToday ? '1px solid rgba(251, 191, 36, 0.45)' : '1px solid var(--border)',
                  background: inMyDayToday ? 'rgba(251, 191, 36, 0.12)' : 'var(--bg-subtle)',
                  color: inMyDayToday ? '#fbbf24' : 'var(--text)',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px'
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Icon name="sun" size={15} />
                  <span>{inMyDayToday ? 'In My Day' : 'Add to My Day'}</span>
                </span>
                {inMyDayToday && <span style={{ fontSize: '10.5px', opacity: 0.85 }}>✓</span>}
              </button>
            );
          })()}

          {(() => {
            const isPinned = onTogglePin
              ? isPinnedInCurrentContext
              : isTodoPinnedInContext(todo, currentPinContext);
            const pinLabel = currentPinContext === 'today'
              ? (isPinned ? 'Pinned in My Day' : 'Pin in My Day')
              : (isPinned ? 'Pinned to Top' : 'Pin to Top');

            return (
              <button
                type="button"
                onClick={() => {
                  if (onTogglePin) {
                    onTogglePin();
                  } else {
                    syncEngine.togglePinTodo(todo.id, currentPinContext);
                  }
                }}
                style={{
                  padding: '10px 12px',
                  borderRadius: '12px',
                  border: isPinned ? '1px solid rgba(245, 158, 11, 0.5)' : '1px solid var(--border)',
                  background: isPinned ? 'rgba(245, 158, 11, 0.14)' : 'var(--bg-subtle)',
                  color: isPinned ? '#f59e0b' : 'var(--text)',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px'
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Icon name={isPinned ? 'pinFilled' : 'pin'} size={15} />
                  <span>{pinLabel}</span>
                </span>
                {isPinned && <span style={{ fontSize: '10.5px', opacity: 0.85 }}>✓</span>}
              </button>
            );
          })()}
        </div>

        {/* SUBTASKS / STEPS */}
        <div style={{
          padding: '12px',
          borderRadius: '12px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>
              Subtasks / Steps
            </span>
            {steps.length > 0 && (
              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary)' }}>
                {doneStepsCount}/{steps.length} done
              </span>
            )}
          </div>

          {steps.map((step) => (
            <div
              key={step.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 8px',
                borderRadius: '8px',
                background: 'var(--surface)',
                border: '1px solid var(--border)'
              }}
            >
              <button
                type="button"
                onClick={() => syncEngine.toggleStep(todo.id, step.id)}
                style={{
                  width: '17px',
                  height: '17px',
                  minWidth: '17px',
                  borderRadius: '5px',
                  border: step.completed ? 'none' : '1.5px solid var(--text-muted)',
                  background: step.completed ? '#10b981' : 'transparent',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                {step.completed && <Icon name="check" size={11} />}
              </button>
              <span
                dir={detectBidiDirection(step.title)}
                style={{
                  flex: 1,
                  fontSize: '12.5px',
                  color: step.completed ? 'var(--text-muted)' : 'var(--text)',
                  textDecoration: step.completed ? 'line-through' : 'none',
                  wordBreak: 'break-word',
                  unicodeBidi: 'plaintext',
                  textAlign: detectBidiDirection(step.title) === 'rtl' ? 'right' : 'left'
                }}
              >
                {step.title}
              </span>
              <button
                type="button"
                onClick={() => syncEngine.deleteStep(todo.id, step.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px'
                }}
                title="Remove step"
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          ))}

          <form onSubmit={handleAddStep} style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
            <input
              ref={stepInputRef}
              type="text"
              placeholder="+ Add a step..."
              value={newStepText}
              onChange={(e) => setNewStepText(e.target.value)}
              dir="auto"
              style={{
                flex: 1,
                padding: '7px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '15px',
                outline: 'none',
                textAlign: 'start'
              }}
            />
            {newStepText.trim() && (
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'var(--primary)',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Add
              </button>
            )}
          </form>
        </div>

        {/* LIST & PRIORITY GRID */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <div>
            <label style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              List
            </label>
            <StyledSelect
              value={todo.listId || 'inbox'}
              onChange={(val) => syncEngine.updateTodo(todo.id, { listId: val })}
              deviceType={deviceType}
              modalTitle="Move to List"
              headerIcon="list"
              testId="detail-list-select"
              wrapperStyle={{ width: '100%' }}
              options={lists.map((l) => ({
                value: l.id,
                label: l.name,
                icon: normalizeListIcon(l.icon)
              }))}
              buttonStyle={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                color: 'var(--text)',
                fontSize: '12.5px',
                fontWeight: 600
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Priority
            </label>
            <StyledSelect
              value={todo.priority || 'medium'}
              onChange={(val) => syncEngine.updateTodo(todo.id, { priority: val })}
              deviceType={deviceType}
              modalTitle="Priority"
              headerIcon="flag"
              testId="detail-priority-select"
              wrapperStyle={{ width: '100%' }}
              options={[
                { value: 'low', label: 'Low', dotColor: '#38bdf8' },
                { value: 'medium', label: 'Medium', dotColor: '#f59e0b' },
                { value: 'high', label: 'High Priority', dotColor: '#ef4444', color: '#ef4444' }
              ]}
              buttonStyle={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                color: todo.priority === 'high' ? '#ef4444' : 'var(--text)',
                fontSize: '12.5px',
                fontWeight: 600
              }}
            />
          </div>
        </div>

        {/* DUE DATE & REMINDER TIME */}
        <div style={{
          padding: '12px',
          borderRadius: '12px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Due Date & Reminder
            </span>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                onClick={() => setQuickDate(0)}
                style={{
                  padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)',
                  background: todo.dueDate === todayStr ? 'var(--tag-bg)' : 'var(--surface)',
                  color: todo.dueDate === todayStr ? 'var(--primary)' : 'var(--text-muted)',
                  fontSize: '10.5px', fontWeight: 700, cursor: 'pointer'
                }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setQuickDate(1)}
                style={{
                  padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)',
                  background: 'var(--surface)', color: 'var(--text-muted)',
                  fontSize: '10.5px', fontWeight: 700, cursor: 'pointer'
                }}
              >
                Tomorrow
              </button>
              {todo.dueDate && (
                <button
                  type="button"
                  onClick={() => setQuickDate(null)}
                  style={{
                    padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)',
                    background: 'var(--surface)', color: 'var(--text-muted)',
                    fontSize: '10.5px', fontWeight: 600, cursor: 'pointer'
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                Date ({calendarType === 'shamsi' ? 'شمسی' : (calendarType === 'islamic' ? 'قمری' : 'Gregorian')})
              </label>
              <button
                type="button"
                onClick={() => setShowCalendarModal(true)}
                style={{
                  width: '100%',
                  padding: '7px 8px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: todo.dueDate ? 'var(--text)' : 'var(--text-muted)',
                  fontSize: '12px',
                  fontWeight: todo.dueDate ? 700 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  textAlign: 'left',
                  gap: '6px'
                }}
              >
                <span
                  dir={calendarType === 'gregorian' ? 'ltr' : 'rtl'}
                  style={{
                    unicodeBidi: 'isolate',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: todo.dueDate ? 'var(--primary)' : 'var(--text-muted)'
                  }}
                >
                  {todo.dueDate
                    ? formatCalendarDate(todo.dueDate, calendarType)
                    : (calendarType === 'shamsi' ? 'انتخاب تاریخ...' : (calendarType === 'islamic' ? 'اختر التاريخ...' : 'Select date...'))}
                </span>
                <span style={{ fontSize: '12px', opacity: 0.8, flexShrink: 0 }}>📅</span>
              </button>
            </div>
            <div>
              <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                Reminder Time
              </label>
              <input
                type="time"
                value={todo.reminderTime || ''}
                onChange={(e) => syncEngine.updateTodo(todo.id, { reminderTime: e.target.value || null })}
                style={{
                  width: '100%', padding: '7px 8px', borderRadius: '8px',
                  border: '1px solid var(--border)', background: 'var(--surface)',
                  color: 'var(--text)', fontSize: '12px'
                }}
              />
            </div>
          </div>

          {/* Recurrence */}
          <div>
            <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
              Repeat Schedule
            </label>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <StyledSelect
                value={todo.recurrence || 'none'}
                onChange={(val) => syncEngine.updateTodo(todo.id, { recurrence: val })}
                deviceType={deviceType}
                modalTitle="Repeat Schedule"
                headerIcon="repeat"
                testId="repeat-schedule-select"
                wrapperStyle={{ flex: 1, minWidth: 0 }}
                options={[
                  { value: 'none', label: 'Does not repeat' },
                  { value: 'daily', label: 'Daily' },
                  { value: 'weekdays', label: 'Weekdays (Mon–Fri)' },
                  { value: 'weekly', label: 'Weekly' },
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'custom', label: 'Custom interval (days)' }
                ]}
                buttonStyle={{
                  width: '100%',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12.5px',
                  fontWeight: 600
                }}
              />

              {todo.recurrence === 'custom' && (
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={recurrenceIntervalDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRecurrenceIntervalDraft(val);
                    const parsed = parseInt(val, 10);
                    if (!Number.isNaN(parsed) && parsed >= 1) {
                      syncEngine.updateTodo(todo.id, { recurrenceInterval: Math.min(365, parsed) });
                    }
                  }}
                  onBlur={() => {
                    const parsed = parseInt(recurrenceIntervalDraft, 10);
                    const clamped = Number.isNaN(parsed) ? 1 : Math.min(365, Math.max(1, parsed));
                    setRecurrenceIntervalDraft(String(clamped));
                    if (clamped !== (todo.recurrenceInterval || 1)) {
                      syncEngine.updateTodo(todo.id, { recurrenceInterval: clamped });
                    }
                  }}
                  style={{
                    width: '56px', padding: '7px 8px', borderRadius: '8px',
                    border: '1px solid var(--border)', background: 'var(--surface)',
                    color: 'var(--text)', fontSize: '12px'
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* TEXT NOTES */}
        <div>
          <label style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '5px' }}>
            Notes
          </label>
          <textarea
            ref={notesInputRef}
            rows={4}
            placeholder="Add notes, links, or details..."
            value={notesText}
            onChange={(e) => handleNotesChange(e.target.value)}
            onBlur={commitNotes}
            dir={hasPersianChar(notesText) ? 'rtl' : 'ltr'}
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: '12px',
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
              color: 'var(--text)',
              fontSize: '15px',
              lineHeight: 1.45,
              resize: 'vertical',
              outline: 'none',
              textAlign: hasPersianChar(notesText) ? 'right' : 'left'
            }}
          />
        </div>

        {/* STYLUS HANDWRITING / SKETCH */}
        <div style={{
          padding: '12px',
          borderRadius: '12px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Stylus / S-Pen Sketch
            </span>
            <button
              type="button"
              onClick={() => onOpenCanvas(todo.id, todo.handwriting)}
              style={{
                background: 'none', border: 'none', color: 'var(--primary)',
                fontSize: '11.5px', fontWeight: 700, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '4px'
              }}
            >
              <Icon name="pen" size={13} />
              <span>{todo.handwriting ? 'Edit Sketch' : 'Add Sketch'}</span>
            </button>
          </div>

          {todo.handwriting && !isInlineNote && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <img
                src={todo.handwriting}
                alt="Handwritten note"
                onClick={() => onOpenCanvas(todo.id, todo.handwriting)}
                style={{
                  width: '100%',
                  maxHeight: '140px',
                  objectFit: 'contain',
                  background: 'transparent',
                  filter: document.body.getAttribute('data-theme')?.match(/minimal|editorial|matcha|sakura/) ? 'none' : 'invert(1) brightness(1.25)',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  cursor: 'pointer'
                }}
              />
              <button
                type="button"
                onClick={() => syncEngine.updateTodo(todo.id, { handwriting: null })}
                style={{
                  alignSelf: 'flex-end',
                  background: 'none',
                  border: 'none',
                  color: '#ef4444',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Remove Sketch
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer with Delete */}
      <div style={{
        padding: '12px 16px',
        borderTop: '1px solid var(--border)',
        backgroundColor: 'var(--bg-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
          {todo.updatedAt ? `Updated ${new Date(todo.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
        </span>
        <button
          type="button"
          onClick={() => onDeleteTodo(todo)}
          style={{
            padding: '7px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            background: 'rgba(239, 68, 68, 0.1)',
            color: '#ef4444',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '5px'
          }}
        >
          <Icon name="trash" size={13} />
          <span>Delete Task</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {deviceType === 'phone' ? (
        <div
          onClick={handleClose}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            zIndex: 180,
            display: 'flex',
            alignItems: 'flex-end'
          }}
        >
          {panelContent}
        </div>
      ) : isOverlay ? (
        <div
          onClick={handleClose}
          data-detail-drawer-backdrop="true"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.42)',
            backdropFilter: 'blur(2px)',
            zIndex: 50,
            display: 'flex',
            justifyContent: 'flex-end'
          }}
        >
          {panelContent}
        </div>
      ) : (
        panelContent
      )}

      {showCalendarModal && (
        <CalendarPickerModal
          isOpen={showCalendarModal}
          value={todo.dueDate}
          todayStr={todayStr}
          calendarType={calendarType}
          deviceType={deviceType}
          onSelect={(newDate) => syncEngine.updateTodo(todo.id, { dueDate: newDate })}
          onClose={() => setShowCalendarModal(false)}
        />
      )}
    </>
  );
}
