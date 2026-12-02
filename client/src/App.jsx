import React, { useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import {
  syncEngine,
  isTodoInMyDay,
  isTodoLeftoverFromEarlier,
  isTodoPinnedInContext as sharedIsTodoPinnedInContext,
  detectDeviceType,
  normalizeListIcon,
  hasPersianChar,
  detectBidiDirection,
  splitTitleForBidi
} from './syncEngine';
import HandwritingCanvas from './components/HandwritingCanvas';
import AnalyticsDashboard from './components/AnalyticsDashboard';
import ThemeSettingsModal, { ALL_THEMES } from './components/ThemeSettingsModal';
import DailyPlannerModal from './components/DailyPlannerModal';
import CustomListsModal from './components/CustomListsModal';
import EditListModal from './components/EditListModal';
import DevicesPairingModal from './components/DevicesPairingModal';
import SettingsModal from './components/SettingsModal';
import CalendarPickerModal from './components/CalendarPickerModal';
import {
  getStoredCalendarType,
  setStoredCalendarType,
  getStoredDayStartHour,
  setStoredDayStartHour,
  getLogicalDateStr,
  isSameLogicalDay,
  formatCalendarDate,
  formatDayDateHeader,
  formatDueDateBadge,
  formatFullHeaderDate
} from './utils/calendar';
import TaskDetailPanel from './components/TaskDetailPanel';
import StyledSelect from './components/StyledSelect';
import { Icon, parseNaturalTaskInput } from './components/SvgIcons';

export function BidiTaskTitle({ title }) {
  if (!title) return null;
  const bidi = splitTitleForBidi(title);
  if (bidi.isSplit) {
    return (
      <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>
        {bidi.prefix}{' '}
        <bdi dir="rtl" style={{ display: 'inline-block', unicodeBidi: 'isolate' }}>
          {bidi.paren}
        </bdi>
      </span>
    );
  }
  const isRtl = bidi.dir === 'rtl';
  return (
    <span
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        unicodeBidi: 'plaintext',
        textAlign: isRtl ? 'right' : 'left',
        display: 'inline-block',
        width: '100%'
      }}
    >
      {title}
    </span>
  );
}

export const handwritingCropCache = new Map();

export function cropCanvasInk(canvas, pad = 6) {
  try {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    let minX = w, minY = h, maxX = 0, maxY = 0;
    let hasInk = false;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alpha = d[(y * w + x) * 4 + 3];
        if (alpha > 12) {
          hasInk = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (!hasInk) return null;

    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(w, maxX + pad);
    maxY = Math.min(h, maxY + pad);

    const cropW = Math.max(1, maxX - minX);
    const cropH = Math.max(1, maxY - minY);

    const c = document.createElement('canvas');
    c.width = cropW;
    c.height = cropH;
    const cCtx = c.getContext('2d');
    cCtx.drawImage(canvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
    return c.toDataURL('image/png');
  } catch (err) {
    return canvas.toDataURL('image/png');
  }
}

export function HandwrittenTitle({ src, isCompleted, isDarkTheme }) {
  const [trimmedSrc, setTrimmedSrc] = useState(src);

  useEffect(() => {
    if (!src || !src.startsWith('data:image')) {
      setTrimmedSrc(src);
      return;
    }
    if (handwritingCropCache.has(src)) {
      setTrimmedSrc(handwritingCropCache.get(src));
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        let minX = c.width, minY = c.height, maxX = 0, maxY = 0;
        let found = false;
        for (let y = 0; y < c.height; y++) {
          for (let x = 0; x < c.width; x++) {
            const a = d[(y * c.width + x) * 4 + 3];
            if (a > 12) {
              found = true;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (cancelled) return;
        if (found && (maxX - minX < c.width * 0.92 || maxY - minY < c.height * 0.92)) {
          const pad = 6;
          minX = Math.max(0, minX - pad);
          minY = Math.max(0, minY - pad);
          maxX = Math.min(c.width, maxX + pad);
          maxY = Math.min(c.height, maxY + pad);
          const cw = Math.max(1, maxX - minX);
          const ch = Math.max(1, maxY - minY);
          const c2 = document.createElement('canvas');
          c2.width = cw;
          c2.height = ch;
          const ctx2 = c2.getContext('2d');
          ctx2.drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
          const croppedUrl = c2.toDataURL('image/png');
          handwritingCropCache.set(src, croppedUrl);
          setTrimmedSrc(croppedUrl);
        } else {
          handwritingCropCache.set(src, src);
          setTrimmedSrc(src);
        }
      } catch (err) {
        if (!cancelled) setTrimmedSrc(src);
      }
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      minHeight: '34px',
      maxHeight: '44px',
      verticalAlign: 'middle',
      maxWidth: '100%',
      overflow: 'hidden'
    }}>
      <img
        src={trimmedSrc}
        alt="Handwritten note"
        style={{
          maxHeight: '42px',
          maxWidth: '100%',
          height: 'auto',
          objectFit: 'contain',
          filter: isDarkTheme ? 'invert(1) brightness(1.2)' : 'none',
          opacity: isCompleted ? 0.45 : 1,
          pointerEvents: 'none'
        }}
      />
    </div>
  );
}

export default function App() {
  const [syncState, setSyncState] = useState(() => ({
    status: syncEngine.status || 'SYNCING',
    todos: Object.values(syncEngine.todos || {}).filter(t => !t.deletedAt),
    lists: syncEngine.lists && syncEngine.lists.length > 0 ? syncEngine.lists : [],
    onlineDevices: syncEngine.onlineDevices || [],
    pendingCount: syncEngine.mutationQueue?.length || 0,
    p2pInfo: syncEngine.p2pEngine ? syncEngine.p2pEngine.getInfo() : { activeP2PCount: 0, peers: [], pairedDevices: [], nearbyPeers: [], pendingRequests: [] }
  }));

  // Restore persisted view & list if available
  const initialViewState = (() => {
    try {
      const raw = localStorage.getItem('synctodo_last_view_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.activeView === 'string') {
          return parsed;
        }
      }
    } catch (_) {}
    return null;
  })();

  // Navigation & View state
  const [activeView, setActiveView] = useState(initialViewState?.activeView || 'today');
  const [selectedListId, setSelectedListId] = useState(initialViewState?.selectedListId || null);
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Per-view preferences (sortByDate, filterRecurring, filterHandwriting, filterPriority)
  // Each list and smart view (e.g. My Day, All Tasks) remembers its own preferences independently
  const [viewPreferences, setViewPreferences] = useState(() => {
    try {
      const raw = localStorage.getItem('synctodo_view_preferences_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  });

  const currentViewKey = (activeView === 'list' && selectedListId) ? `list:${selectedListId}` : activeView;
  const currentViewKeyRef = useRef(currentViewKey);
  currentViewKeyRef.current = currentViewKey;

  const currentViewPrefs = viewPreferences[currentViewKey] || {};
  const sortByDate = Boolean(currentViewPrefs.sortByDate);
  const filterRecurring = Boolean(currentViewPrefs.filterRecurring);
  const filterHandwriting = Boolean(currentViewPrefs.filterHandwriting);
  const filterPriority = currentViewPrefs.filterPriority || 'all';

  const updateCurrentViewPref = useCallback((prefKey, valueOrFn) => {
    const targetKey = currentViewKeyRef.current;
    setViewPreferences(prev => {
      const current = prev[targetKey] || {};
      const nextVal = typeof valueOrFn === 'function' ? valueOrFn(current[prefKey]) : valueOrFn;
      const nextPrefs = {
        ...prev,
        [targetKey]: {
          ...current,
          [prefKey]: nextVal
        }
      };
      try {
        localStorage.setItem('synctodo_view_preferences_v1', JSON.stringify(nextPrefs));
      } catch (_) {}
      return nextPrefs;
    });
  }, []);

  const toggleSortByDate = useCallback(() => {
    updateCurrentViewPref('sortByDate', prev => !prev);
  }, [updateCurrentViewPref]);

  const setFilterRecurring = useCallback((valOrFn) => {
    updateCurrentViewPref('filterRecurring', valOrFn);
  }, [updateCurrentViewPref]);

  const setFilterHandwriting = useCallback((valOrFn) => {
    updateCurrentViewPref('filterHandwriting', valOrFn);
  }, [updateCurrentViewPref]);

  const setFilterPriority = useCallback((valOrFn) => {
    updateCurrentViewPref('filterPriority', valOrFn);
  }, [updateCurrentViewPref]);
  const [selectedTodoId, setSelectedTodoId] = useState(null);
  const [taskDrag, setTaskDrag] = useState(null);
  const [listDrag, setListDrag] = useState(null);
  const taskDragRef = useRef({ active: false });
  const taskDragFloatingRef = useRef(null);
  const listDragRef = useRef({ active: false });
  const pendingPointerDragRef = useRef(null);
  const sortedActiveRef = useRef([]);
  const listsRef = useRef([]);
  const didDragRef = useRef(false);
  const dragTimeoutRef = useRef(null);
  const [newHandwritingIsInline, setNewHandwritingIsInline] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const inputBlurTimerRef = useRef(null);
  const quickAddActionPressRef = useRef(false);
  const quickAddActionTimerRef = useRef(null);
  const lastKeyboardHideTimeRef = useRef(0);
  const clickLockoutTimerRef = useRef(null);
  const isIgnoreClicksRef = useRef(false);
  const [isIgnoringClicks, setIsIgnoringClicks] = useState(false);
  const mainRef = useRef(null);

  const cancelBlurInput = useCallback(() => {
    if (inputBlurTimerRef.current) {
      clearTimeout(inputBlurTimerRef.current);
      inputBlurTimerRef.current = null;
    }
  }, []);

  const markQuickAddActionPress = useCallback(() => {
    quickAddActionPressRef.current = true;
    if (quickAddActionTimerRef.current) clearTimeout(quickAddActionTimerRef.current);
    quickAddActionTimerRef.current = setTimeout(() => {
      quickAddActionPressRef.current = false;
      quickAddActionTimerRef.current = null;
    }, 600);
  }, []);

  const scheduleBlurInput = useCallback((delayMs = 180) => {
    cancelBlurInput();
    const wait = quickAddActionPressRef.current ? Math.max(delayMs, 320) : delayMs;
    inputBlurTimerRef.current = setTimeout(() => {
      inputBlurTimerRef.current = null;
      const activeEl = document.activeElement;
      if (activeEl && (activeEl === quickAddInputRef.current || activeEl === searchInputRef.current)) {
        return;
      }
      setIsInputFocused(false);
    }, wait);
  }, [cancelBlurInput]);

  const dismissPhoneKeyboardNow = useCallback(() => {
    cancelBlurInput();
    quickAddActionPressRef.current = false;
    if (quickAddActionTimerRef.current) {
      clearTimeout(quickAddActionTimerRef.current);
      quickAddActionTimerRef.current = null;
    }
    if (quickAddInputRef.current) {
      quickAddInputRef.current.blur();
    }
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
      document.activeElement.blur();
    }
    setIsInputFocused(false);
    lastKeyboardHideTimeRef.current = Date.now();
    try { window.AndroidBridge?.hideKeyboard?.(); } catch (_) {}
  }, [cancelBlurInput]);

  useEffect(() => {
    return () => {
      if (inputBlurTimerRef.current) clearTimeout(inputBlurTimerRef.current);
      if (quickAddActionTimerRef.current) clearTimeout(quickAddActionTimerRef.current);
      if (clickLockoutTimerRef.current) clearTimeout(clickLockoutTimerRef.current);
      if (dragTimeoutRef.current) clearTimeout(dragTimeoutRef.current);
    };
  }, []);

  const triggerClickLockout = (ms = 350) => {
    isIgnoreClicksRef.current = true;
    setIsIgnoringClicks(true);
    if (clickLockoutTimerRef.current) clearTimeout(clickLockoutTimerRef.current);
    clickLockoutTimerRef.current = setTimeout(() => {
      clickLockoutTimerRef.current = null;
      isIgnoreClicksRef.current = false;
      setIsIgnoringClicks(false);
    }, ms);
  };

  // List Editing state (Option A header edit & Option B context menu / long-press)
  const [editingList, setEditingList] = useState(null);
  const [listContextMenu, setListContextMenu] = useState(null); // { x, y, list }

  // Save active view & list to localStorage whenever changed
  useEffect(() => {
    try {
      localStorage.setItem('synctodo_last_view_v1', JSON.stringify({ activeView, selectedListId }));
    } catch (_) {}
  }, [activeView, selectedListId]);

  // Keep scroll position map per view/list
  const scrollContainerRef = useRef(null);
  const viewScrollMap = useRef((() => {
    try {
      const raw = localStorage.getItem('synctodo_scroll_positions_v1');
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  })());

  useLayoutEffect(() => {
    const targetScroll = viewScrollMap.current[currentViewKey] || 0;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = targetScroll;
    }
    const raf = requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = targetScroll;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [currentViewKey]);

  // Task creation state
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState('medium');
  const [newDueDate, setNewDueDate] = useState('');
  const [newRecurrence, setNewRecurrence] = useState('none');
  const [newRecurrenceInterval, setNewRecurrenceInterval] = useState(1);
  const [newHandwriting, setNewHandwriting] = useState(null);
  const [showInlinePenStrip, setShowInlinePenStrip] = useState(false);
  const [showQuickAddCalendar, setShowQuickAddCalendar] = useState(false);

  // Modals state
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDevicesModal, setShowDevicesModal] = useState(false);
  const [calendarType, setCalendarType] = useState(getStoredCalendarType);
  const [dayStartHour, setDayStartHour] = useState(getStoredDayStartHour);

  // Show weekday in task cards preference
  const [showWeekdayInTasks, setShowWeekdayInTasks] = useState(() => {
    try {
      return localStorage.getItem('synctodo_show_weekday_in_tasks') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleShowWeekdayInTasks = (val) => {
    setShowWeekdayInTasks(val);
    try {
      localStorage.setItem('synctodo_show_weekday_in_tasks', String(val));
    } catch {}
  };



  // Hold-to-drag timer & sheet touch scroll tracking refs
  const cardHoldTimerRef = useRef(null);
  const touchStartCoordRef = useRef(null);
  const isTouchScrollingRef = useRef(false);
  const lastListTouchTimeRef = useRef(0);
  const appMountedTimeRef = useRef(Date.now());
  const appResumeTimeRef = useRef(0);

  const handleSelectCalendarType = (type) => {
    setCalendarType(type);
    setStoredCalendarType(type);
  };

  const handleSelectDayStartHour = (hour) => {
    setDayStartHour(hour);
    setStoredDayStartHour(hour);
  };
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showPlannerModal, setShowPlannerModal] = useState(false);
  const [showListsModal, setShowListsModal] = useState(false);
  const [showListPickerSheet, setShowListPickerSheet] = useState(false);
  const [showCanvasModal, setShowCanvasModal] = useState(false);
  const [canvasTargetTodoId, setCanvasTargetTodoId] = useState(null);
  const [canvasInitialImage, setCanvasInitialImage] = useState(null);

  // Leftovers / Carry-Forward state (driven directly by synced task state across devices)
  const [showLeftoversPicker, setShowLeftoversPicker] = useState(false);
  const [selectedLeftoverIds, setSelectedLeftoverIds] = useState(new Set());
  const [carryForwardNotice, setCarryForwardNotice] = useState(null);

  // Undo Toast state
  const [undoToast, setUndoToast] = useState(null); // { message, onUndo }
  const undoTimerRef = useRef(null);

  // Touch Swipe state for task cards
  const [swipedTodoId, setSwipedTodoId] = useState(null); // todo.id with left-swipe actions open
  const [activeSwipe, setActiveSwipe] = useState(null); // { id, dir: 'left' | 'right' }
  const [completingTodoIds, setCompletingTodoIds] = useState({});
  const touchSwipeRef = useRef({
    id: null,
    startX: 0,
    startY: 0,
    deltaX: 0,
    axis: null,
    wasOpen: false,
    isCompleted: false,
    wasThresholdCrossed: false,
    cardEl: null,
    surfaceEl: null
  });
  const swipeResetTimersRef = useRef(new Map());
  const swipeCompleteTimersRef = useRef(new Map());
  const lastSwipeActionTimeRef = useRef(0);

  useEffect(() => {
    const resetTimers = swipeResetTimersRef.current;
    const completeTimers = swipeCompleteTimersRef.current;
    return () => {
      resetTimers.forEach(t => clearTimeout(t));
      completeTimers.forEach(t => {
        if (t?.t1) clearTimeout(t.t1);
        if (t?.t2) clearTimeout(t.t2);
      });
    };
  }, []);

  // Inline Quick-Add Pen Canvas refs
  const inlineCanvasRef = useRef(null);
  const inlineDrawingRef = useRef(false);
  const [inlineHasInk, setInlineHasInk] = useState(false);

  // List Selection & Hold-to-Delete state
  const [listSelectMode, setListSelectMode] = useState(false);
  const [selectedListIds, setSelectedListIds] = useState(new Set());
  const [listsToDelete, setListsToDelete] = useState(null);
  const listLongPressTimerRef = useRef(null);
  const didLongPressRef = useRef(false);

  const searchInputRef = useRef(null);
  const quickAddInputRef = useRef(null);

  const [deviceType, setDeviceType] = useState(detectDeviceType());
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800
  }));
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('synctodo_sidebar_collapsed') === 'true';
    } catch (_) {
      return false;
    }
  });
  const [isCompactSidebarOpen, setIsCompactSidebarOpen] = useState(false);

  const toggleSidebar = () => {
    const isNarrow = deviceTypeRef.current !== 'phone' && window.innerWidth < 780;
    if (isNarrow) {
      setIsCompactSidebarOpen(prev => !prev);
    } else {
      setIsSidebarCollapsed(prev => {
        const next = !prev;
        try { localStorage.setItem('synctodo_sidebar_collapsed', String(next)); } catch (_) {}
        return next;
      });
    }
  };

  const deviceTypeRef = useRef(deviceType);
  useEffect(() => {
    deviceTypeRef.current = deviceType;
  }, [deviceType]);
  const lastActiveInputRef = useRef(null);
  const [styledSelectOpenCount, setStyledSelectOpenCount] = useState(0);

  useEffect(() => {
    const onToggle = (e) => setStyledSelectOpenCount(e?.detail?.count || 0);
    window.addEventListener('styledselect-toggle', onToggle);
    return () => window.removeEventListener('styledselect-toggle', onToggle);
  }, []);

  // Android hardware back button & modal management
  const anyModalOpen = Boolean(
    styledSelectOpenCount > 0 ||
    isInputFocused ||
    isCompactSidebarOpen ||
    showListPickerSheet ||
    selectedTodoId ||
    showCanvasModal ||
    showSettingsModal ||
    showDevicesModal ||
    showThemeModal ||
    showPlannerModal ||
    showListsModal ||
    showQuickAddCalendar ||
    editingList ||
    listContextMenu ||
    (listsToDelete && listsToDelete.length > 0)
  );

  useEffect(() => {
    if (window.AndroidBridge && window.AndroidBridge.setModalOpen) {
      try {
        window.AndroidBridge.setModalOpen(anyModalOpen);
      } catch (_) {}
    }
  }, [anyModalOpen]);

  // Monitor keyboard visibility & dismissal (phones only)
  useEffect(() => {
    const handleDismissKeyboard = () => {
      if (deviceTypeRef.current !== 'phone') return;
      cancelBlurInput();
      lastKeyboardHideTimeRef.current = Date.now();
      if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
        document.activeElement.blur();
      }
      setIsInputFocused(false);
    };

    window.addEventListener('keyboardhide', handleDismissKeyboard);

    if (window.visualViewport) {
      let lastVh = window.visualViewport.height;
      let lastIw = window.innerWidth;
      const onViewportResize = () => {
        const vh = window.visualViewport.height;
        const wh = window.innerHeight;
        const iw = window.innerWidth;
        // Ignore orientation rotations where innerWidth changed
        if (Math.abs(iw - lastIw) > 40) {
          lastIw = iw;
          lastVh = vh;
          return;
        }
        // When keyboard closes on phone, visualViewport expands back towards innerHeight
        if (vh >= wh - 70 && lastVh < wh - 120) {
          handleDismissKeyboard();
        }
        lastVh = vh;
        lastIw = iw;
      };
      window.visualViewport.addEventListener('resize', onViewportResize);
      return () => {
        window.removeEventListener('keyboardhide', handleDismissKeyboard);
        window.visualViewport.removeEventListener('resize', onViewportResize);
      };
    }

    return () => {
      window.removeEventListener('keyboardhide', handleDismissKeyboard);
    };
  }, [cancelBlurInput]);

  useEffect(() => {
    window.__handleAndroidBack = () => {
      if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
        cancelBlurInput();
        document.activeElement.blur();
        setIsInputFocused(false);
        lastKeyboardHideTimeRef.current = Date.now();
        try { window.AndroidBridge?.hideKeyboard?.(); } catch (_) {}
        return true;
      }
      if (isInputFocused) {
        cancelBlurInput();
        setIsInputFocused(false);
        lastKeyboardHideTimeRef.current = Date.now();
        try { window.AndroidBridge?.hideKeyboard?.(); } catch (_) {}
        return true;
      }
      // If Android Back just dismissed the IME a moment ago, consume this back press
      // so it does not simultaneously dismiss the underlying modal/panel
      if (Date.now() - lastKeyboardHideTimeRef.current < 220) {
        return true;
      }
      if (typeof window.__closeActiveStyledSelect === 'function' && window.__closeActiveStyledSelect()) {
        return true;
      }
      if (showQuickAddCalendar) {
        setShowQuickAddCalendar(false);
        return true;
      }
      if (listsToDelete && listsToDelete.length > 0) {
        setListsToDelete(null);
        return true;
      }
      if (showCanvasModal) {
        setShowCanvasModal(false);
        return true;
      }
      if (listContextMenu) {
        setListContextMenu(null);
        return true;
      }
      if (editingList) {
        setEditingList(null);
        return true;
      }
      if (showListsModal) {
        setShowListsModal(false);
        return true;
      }
      if (showPlannerModal) {
        setShowPlannerModal(false);
        return true;
      }
      if (showThemeModal) {
        setShowThemeModal(false);
        return true;
      }
      if (showDevicesModal) {
        setShowDevicesModal(false);
        return true;
      }
      if (showSettingsModal) {
        setShowSettingsModal(false);
        return true;
      }
      if (showListPickerSheet) {
        setShowListPickerSheet(false);
        handleExitListSelect();
        return true;
      }
      if (isCompactSidebarOpen) {
        setIsCompactSidebarOpen(false);
        return true;
      }
      if (selectedTodoId) {
        setSelectedTodoId(null);
        return true;
      }
      return false;
    };
  }, [
    cancelBlurInput, isInputFocused, isCompactSidebarOpen, listsToDelete, showCanvasModal, editingList,
    listContextMenu, showListsModal, showPlannerModal, showThemeModal, showDevicesModal, showSettingsModal,
    showQuickAddCalendar, showListPickerSheet, selectedTodoId
  ]);


  const triggerUndoToast = (config, onUndoFn) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    const toastKey = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const toastData = typeof config === 'string'
      ? { key: toastKey, message: config, actionLabel: config, onUndo: onUndoFn }
      : { key: toastKey, ...config, onUndo: onUndoFn };
    setUndoToast(toastData);
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 5200);
  };

  const handleUndoClick = () => {
    if (!undoToast) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    try {
      undoToast.onUndo?.();
    } catch (e) {
      console.error(e);
    }
    setUndoToast(null);
  };

  const getTomorrowLogicalDateStr = () => {
    const [y, m, d] = todayStr.split('-').map(Number);
    const nextDay = new Date(y, m - 1, d + 1);
    return `${nextDay.getFullYear()}-${String(nextDay.getMonth() + 1).padStart(2, '0')}-${String(nextDay.getDate()).padStart(2, '0')}`;
  };

  const handleAddTodoAgainTomorrow = (todoObj) => {
    if (!todoObj) return null;
    const tomorrowStr = getTomorrowLogicalDateStr();
    const origSteps = Array.isArray(todoObj.steps) ? todoObj.steps : [];
    const hasUncheckedStep = origSteps.some(s => !s.completed);
    const nextSteps = origSteps.map(s => ({
      ...s,
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      completed: hasUncheckedStep ? Boolean(s.completed) : false
    }));

    const created = syncEngine.addTodo(
      todoObj.title || 'Untitled task',
      todoObj.listId || 'inbox',
      todoObj.priority || 'medium',
      tomorrowStr,
      todoObj.notes || '',
      {
        dueTime: todoObj.dueTime || null,
        reminderTime: todoObj.reminderTime || null,
        handwriting: todoObj.handwriting || null,
        isInlineHandwriting: Boolean(todoObj.isInlineHandwriting),
        steps: nextSteps,
        inMyDay: false,
        plannedDate: null,
        pinned: Boolean(todoObj.pinned),
        pinnedIn: Array.isArray(todoObj.pinnedIn) ? [...todoObj.pinnedIn] : [],
        pinnedAt: todoObj.pinned ? (todoObj.pinnedAt || Date.now()) : null,
        ...(Array.isArray(todoObj.pinnedIn) && todoObj.pinnedIn.includes('today') && typeof (todoObj.myDayOrder ?? todoObj.order) === 'number'
          ? { myDayOrder: todoObj.myDayOrder ?? todoObj.order }
          : {}),
        // "Again Tomorrow" is a one-off copy so it does not duplicate recurring series
        recurrence: 'none',
        recurrenceInterval: 1
      }
    );

    triggerUndoToast({
      action: 'scheduled',
      actionLabel: 'Added for tomorrow',
      title: todoObj.title || 'Untitled task'
    }, () => {
      if (created?.id) syncEngine.deleteTodo(created.id);
    });
    return created;
  };

  const handleAddTomorrowClick = () => {
    if (!undoToast?.onAddTomorrow) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    try {
      undoToast.onAddTomorrow();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteTodoWithUndo = (todoObj) => {
    if (!todoObj) return;
    const snapshot = JSON.parse(JSON.stringify(todoObj));
    syncEngine.deleteTodo(todoObj.id);
    if (selectedTodoId === todoObj.id) {
      setSelectedTodoId(null);
    }
    triggerUndoToast({
      action: 'deleted',
      actionLabel: 'Task deleted',
      title: todoObj.title || 'Untitled task'
    }, () => {
      syncEngine.restoreTodoSnapshot(snapshot);
    });
  };

  const handleToggleTodoWithUndo = (todoObj) => {
    if (!todoObj) return;
    const snapshot = JSON.parse(JSON.stringify(todoObj));
    const wasCompleted = Boolean(todoObj.completed);
    const { spawnedTodoId } = syncEngine.toggleTodo(todoObj.id) || {};
    if (!wasCompleted) {
      const canAddTomorrow = snapshot.recurrence !== 'daily';
      triggerUndoToast({
        action: 'completed',
        actionLabel: 'Task completed',
        title: todoObj.title || 'Untitled task',
        onAddTomorrow: canAddTomorrow ? () => handleAddTodoAgainTomorrow(snapshot) : null
      }, () => {
        syncEngine.restoreTodoSnapshot(snapshot);
        if (spawnedTodoId) {
          syncEngine.deleteTodo(spawnedTodoId);
        }
      });
    }
  };

  const resetSwipeDomStyles = (cardEl, surfaceEl) => {
    if (cardEl) {
      cardEl.style.height = '';
      cardEl.style.marginBottom = '';
      cardEl.style.opacity = '';
      cardEl.style.overflow = '';
      cardEl.style.pointerEvents = '';
      cardEl.style.transition = '';
      cardEl.style.willChange = '';
    }
    if (surfaceEl) {
      surfaceEl.style.transform = '';
      surfaceEl.style.opacity = '';
      surfaceEl.style.transition = '';
    }
  };

  const updateRightSwipeVisuals = (cardEl, dx, isCompleted) => {
    if (!cardEl) return;
    const bgEl = cardEl.querySelector('[data-swipe-complete-bg]');
    const badgeEl = cardEl.querySelector('[data-swipe-complete-badge]');
    const committed = dx > 65;
    const progress = Math.max(0, Math.min(1, dx / 65));
    if (bgEl) {
      if (isCompleted) {
        bgEl.style.backgroundColor = committed
          ? '#3b82f6'
          : `rgba(59, 130, 246, ${(0.14 + progress * 0.2).toFixed(3)})`;
        bgEl.style.color = committed ? '#ffffff' : '#60a5fa';
      } else {
        bgEl.style.backgroundColor = committed
          ? '#10b981'
          : `rgba(16, 185, 129, ${(0.14 + progress * 0.2).toFixed(3)})`;
        bgEl.style.color = committed ? '#ffffff' : '#10b981';
      }
    }
    if (badgeEl) {
      const scale = committed ? 1.08 : (0.78 + progress * 0.22);
      badgeEl.style.transform = `scale(${scale.toFixed(3)})`;
    }
  };

  const handleCardTouchStart = (e, todo, isCompleted, index, isSwipedOpen) => {
    if (!e.touches || e.touches.length === 0) return;
    if (completingTodoIds[todo.id]) return;
    if (
      Date.now() - appMountedTimeRef.current < 900 ||
      Date.now() - appResumeTimeRef.current < 700
    ) return;

    const existingReset = swipeResetTimersRef.current.get(todo.id);
    if (existingReset) {
      clearTimeout(existingReset);
      swipeResetTimersRef.current.delete(todo.id);
    }

    const touch = e.touches[0];
    const cardEl = e.currentTarget;
    const surfaceEl = cardEl.querySelector('[data-swipe-surface]');
    touchSwipeRef.current = {
      id: todo.id,
      startX: touch.clientX,
      startY: touch.clientY,
      deltaX: 0,
      axis: null,
      wasOpen: isSwipedOpen,
      isCompleted,
      wasThresholdCrossed: false,
      cardEl,
      surfaceEl
    };

    if (cardHoldTimerRef.current) clearTimeout(cardHoldTimerRef.current);
    if (!isCompleted && !e.target.closest('button')) {
      cardHoldTimerRef.current = setTimeout(() => {
        if (
          cardEl &&
          !isSwipedOpen &&
          Date.now() - appMountedTimeRef.current >= 900 &&
          Date.now() - appResumeTimeRef.current >= 700
        ) {
          startTaskDrag(todo, index, touch.clientY, cardEl);
          touchSwipeRef.current = { id: null, startX: 0, startY: 0, deltaX: 0, axis: null, wasOpen: false, isCompleted: false, wasThresholdCrossed: false, cardEl: null, surfaceEl: null };
        }
      }, 620);
    }
  };

  const handleCardTouchMove = (e, todo) => {
    if (!e.touches || e.touches.length === 0) return;
    const s = touchSwipeRef.current;
    if (s.id !== todo.id) return;

    const touch = e.touches[0];
    const dx = touch.clientX - s.startX;
    const dy = touch.clientY - s.startY;

    if (!s.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      if (cardHoldTimerRef.current) {
        clearTimeout(cardHoldTimerRef.current);
        cardHoldTimerRef.current = null;
      }
      s.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
    }

    if (s.axis !== 'x') return;
    s.deltaX = dx;

    if (!s.surfaceEl) {
      s.surfaceEl = s.cardEl?.querySelector('[data-swipe-surface]') || null;
    }
    if (!s.surfaceEl) return;

    if (s.wasOpen) {
      const visualX = Math.max(-245, Math.min(24, -220 + dx));
      s.surfaceEl.style.transition = 'none';
      s.surfaceEl.style.transform = `translate3d(${visualX}px, 0, 0)`;
      return;
    }

    if (dx > 8) {
      setActiveSwipe(prev => (prev?.id === todo.id && prev?.dir === 'right' ? prev : { id: todo.id, dir: 'right' }));
      const visualX = dx <= 110 ? dx : 110 + (dx - 110) * 0.35;
      s.surfaceEl.style.transition = 'none';
      s.surfaceEl.style.transform = `translate3d(${Math.min(220, visualX)}px, 0, 0)`;

      const crossed = dx > 65;
      if (crossed && !s.wasThresholdCrossed) {
        s.wasThresholdCrossed = true;
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          try { navigator.vibrate(10); } catch {}
        }
      } else if (!crossed && s.wasThresholdCrossed) {
        s.wasThresholdCrossed = false;
      }
      updateRightSwipeVisuals(s.cardEl, dx, s.isCompleted);
    } else if (dx < -8) {
      setActiveSwipe(prev => (prev?.id === todo.id && prev?.dir === 'left' ? prev : { id: todo.id, dir: 'left' }));
      const visualX = dx >= -220 ? dx : -220 + (dx + 220) * 0.25;
      s.surfaceEl.style.transition = 'none';
      s.surfaceEl.style.transform = `translate3d(${visualX}px, 0, 0)`;
    } else {
      s.surfaceEl.style.transition = 'none';
      s.surfaceEl.style.transform = `translate3d(${dx}px, 0, 0)`;
    }
  };

  const finishCardTouch = (todo, isLastInGroup, isCancel = false) => {
    if (cardHoldTimerRef.current) {
      clearTimeout(cardHoldTimerRef.current);
      cardHoldTimerRef.current = null;
    }
    if (taskDragRef.current && taskDragRef.current.active) return;

    const s = touchSwipeRef.current;
    if (s.id !== todo.id) return;

    const { deltaX: dx, axis, wasOpen, isCompleted, cardEl, surfaceEl } = s;
    touchSwipeRef.current = { id: null, startX: 0, startY: 0, deltaX: 0, axis: null, wasOpen: false, isCompleted: false, wasThresholdCrossed: false, cardEl: null, surfaceEl: null };

    if (axis !== 'x') return;

    const scheduleSwipeSpringReset = (targetTransform = 'translate3d(0, 0, 0)', clearOpenStyle = true) => {
      if (surfaceEl) {
        surfaceEl.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
        surfaceEl.style.transform = targetTransform;
      }
      const existing = swipeResetTimersRef.current.get(todo.id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        swipeResetTimersRef.current.delete(todo.id);
        if (surfaceEl) {
          surfaceEl.style.transition = '';
          if (clearOpenStyle) {
            surfaceEl.style.transform = '';
          }
        }
        setActiveSwipe(prev => (prev?.id === todo.id ? null : prev));
      }, 230);
      swipeResetTimersRef.current.set(todo.id, timer);
    };

    if (wasOpen) {
      if (!isCancel && dx > 25) {
        if (surfaceEl) {
          surfaceEl.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
          surfaceEl.style.transform = '';
        }
        setSwipedTodoId(null);
        setActiveSwipe(prev => (prev?.id === todo.id ? null : prev));
        lastSwipeActionTimeRef.current = Date.now();
      } else {
        scheduleSwipeSpringReset('translate3d(-220px, 0, 0)', false);
      }
      return;
    }

    if (!isCancel && dx > 65) {
      // Smooth slide-off right + height collapse completion animation
      setSwipedTodoId(null);
      lastSwipeActionTimeRef.current = Date.now();
      setCompletingTodoIds(prev => ({ ...prev, [todo.id]: true }));
      updateRightSwipeVisuals(cardEl, Math.max(dx, 90), isCompleted);

      const cardHeight = cardEl ? Math.round(cardEl.getBoundingClientRect().height) : 0;
      if (cardEl && cardHeight > 0) {
        cardEl.style.height = `${cardHeight}px`;
        cardEl.style.overflow = 'hidden';
        cardEl.style.pointerEvents = 'none';
        cardEl.style.willChange = 'height, opacity, margin-bottom';
      }

      requestAnimationFrame(() => {
        if (surfaceEl) {
          surfaceEl.style.transition = 'transform 0.21s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.19s ease';
          surfaceEl.style.transform = 'translate3d(105%, 0, 0)';
          surfaceEl.style.opacity = '0.2';
        }
        const badgeEl = cardEl?.querySelector('[data-swipe-complete-badge]');
        if (badgeEl) {
          badgeEl.style.transform = 'scale(1.15)';
        }
      });

      const prevTimers = swipeCompleteTimersRef.current.get(todo.id);
      if (prevTimers) {
        clearTimeout(prevTimers.t1);
        clearTimeout(prevTimers.t2);
      }

      const t1 = setTimeout(() => {
        if (cardEl) {
          cardEl.style.transition = 'height 0.17s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.15s ease, margin-bottom 0.17s cubic-bezier(0.4, 0, 0.2, 1)';
          cardEl.style.height = '0px';
          cardEl.style.opacity = '0';
          if (!isLastInGroup) {
            cardEl.style.marginBottom = '-8px';
          }
        }
      }, 135);

      const t2 = setTimeout(() => {
        swipeCompleteTimersRef.current.delete(todo.id);
        resetSwipeDomStyles(cardEl, surfaceEl);
        setActiveSwipe(prev => (prev?.id === todo.id ? null : prev));
        setCompletingTodoIds(prev => {
          if (!prev[todo.id]) return prev;
          const next = { ...prev };
          delete next[todo.id];
          return next;
        });
        handleToggleTodoWithUndo(todo);
      }, 305);

      swipeCompleteTimersRef.current.set(todo.id, { t1, t2 });
      return;
    }

    if (!isCancel && dx < -55) {
      if (surfaceEl) {
        surfaceEl.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
        surfaceEl.style.transform = '';
      }
      setSwipedTodoId(todo.id);
      setActiveSwipe(prev => (prev?.id === todo.id ? null : prev));
      lastSwipeActionTimeRef.current = Date.now();
      return;
    }

    scheduleSwipeSpringReset('translate3d(0, 0, 0)', true);
  };

  const getCurrentPinContext = (todoObj = null) => {
    if (searchQuery.trim()) return 'all';
    if (activeView === 'today') return 'today';
    if (activeView === 'list' && selectedListId) return selectedListId;
    if (activeView === 'all' || activeView === 'backlog') return 'all';
    if (todoObj?.listId) return todoObj.listId;
    return 'today';
  };

  const isTodoPinnedInContext = (todoObj, ctx = null) => {
    if (!todoObj) return false;
    const context = ctx || getCurrentPinContext(todoObj);
    return sharedIsTodoPinnedInContext(todoObj, context);
  };

  const handleTogglePinTodo = (todoObj, explicitContext = null) => {
    if (!todoObj) return;
    const context = explicitContext || getCurrentPinContext(todoObj);
    syncEngine.togglePinTodo(todoObj.id, context);
  };

  const handleStartListSelect = (initialListId) => {
    if (initialListId === 'inbox') return;
    setListSelectMode(true);
    setSelectedListIds(new Set([initialListId]));
  };

  const handleToggleListSelect = (listId) => {
    if (listId === 'inbox') return;
    setSelectedListIds(prev => {
      const next = new Set(prev);
      if (next.has(listId)) {
        next.delete(listId);
      } else {
        next.add(listId);
      }
      if (next.size === 0) {
        setListSelectMode(false);
      }
      return next;
    });
  };

  const handleSelectAllLists = () => {
    const customListIds = syncState.lists.filter(l => l.id !== 'inbox').map(l => l.id);
    if (selectedListIds.size === customListIds.length) {
      setSelectedListIds(new Set());
      setListSelectMode(false);
    } else {
      setSelectedListIds(new Set(customListIds));
    }
  };

  const handleExitListSelect = () => {
    setListSelectMode(false);
    setSelectedListIds(new Set());
  };

  const handleRequestDeleteLists = (lists) => {
    const target = Array.isArray(lists) ? lists : [lists];
    const deletable = target.filter(l => l && l.id !== 'inbox');
    if (deletable.length === 0) return;
    setListsToDelete(deletable);
  };

  const handleConfirmDeleteLists = () => {
    if (!listsToDelete || listsToDelete.length === 0) return;
    const deletedListsSnapshot = JSON.parse(JSON.stringify(listsToDelete));
    const deletedIds = new Set(listsToDelete.map(l => l.id));
    const previousTodoListMap = {};
    syncState.todos.forEach(t => {
      if (t && !t.deletedAt && deletedIds.has(t.listId)) {
        previousTodoListMap[t.id] = t.listId;
      }
    });
    const isSingle = listsToDelete.length === 1;
    const actionLabel = isSingle ? 'List deleted' : `${listsToDelete.length} lists deleted`;
    const listTitle = isSingle ? listsToDelete[0].name : '';

    listsToDelete.forEach(l => {
      syncEngine.deleteList(l.id);
    });

    if (activeView === 'list' && deletedIds.has(selectedListId)) {
      setSelectedListId('inbox');
      setActiveView('list');
    }

    setListsToDelete(null);
    handleExitListSelect();

    triggerUndoToast({
      action: 'deleted',
      actionLabel,
      title: listTitle
    }, () => {
      syncEngine.restoreListsSnapshot(deletedListsSnapshot, previousTodoListMap);
    });
  };

  const handleItemTouchStart = (listId, isSystem) => {
    if (isSystem || listSelectMode) return;
    isTouchScrollingRef.current = false;
    if (listLongPressTimerRef.current) clearTimeout(listLongPressTimerRef.current);
    didLongPressRef.current = false;
    listLongPressTimerRef.current = setTimeout(() => {
      didLongPressRef.current = true;
      pendingPointerDragRef.current = null;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(50); } catch {}
      }
      handleStartListSelect(listId);
    }, 450);
  };

  const handleItemTouchEnd = (listId, isSystem, defaultAction) => {
    if (listLongPressTimerRef.current) {
      clearTimeout(listLongPressTimerRef.current);
      listLongPressTimerRef.current = null;
    }
    if (isTouchScrollingRef.current) {
      isTouchScrollingRef.current = false;
      didLongPressRef.current = false;
      return;
    }
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }
    if (listSelectMode) {
      if (!isSystem) handleToggleListSelect(listId);
    } else if (defaultAction) {
      defaultAction();
    }
    didLongPressRef.current = false;
  };

  const handleItemTouchCancel = () => {
    if (listLongPressTimerRef.current) {
      clearTimeout(listLongPressTimerRef.current);
      listLongPressTimerRef.current = null;
    }
    didLongPressRef.current = false;
  };

  // Theme configuration & auto-scheduler state
  const [themeConfig, setThemeConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('synctodo_theme_config_v2');
      return saved ? JSON.parse(saved) : {
        mode: 'manual',
        darkThemeId: 'nordic',
        lightThemeId: 'minimal',
        lightStartTime: '07:00',
        darkStartTime: '19:00',
        activeThemeId: 'nordic'
      };
    } catch {
      return {
        mode: 'manual',
        darkThemeId: 'nordic',
        lightThemeId: 'minimal',
        lightStartTime: '07:00',
        darkStartTime: '19:00',
        activeThemeId: 'nordic'
      };
    }
  });

  const computeTargetTheme = useCallback((cfg) => {
    let targetTheme = cfg?.activeThemeId || 'nordic';
    if (cfg?.mode === 'system') {
      const isSystemDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      targetTheme = isSystemDark ? (cfg.darkThemeId || 'nordic') : (cfg.lightThemeId || 'minimal');
    } else if (cfg?.mode === 'scheduled') {
      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const lightStart = cfg.lightStartTime || '07:00';
      const darkStart = cfg.darkStartTime || '19:00';
      const isDaytime = lightStart <= darkStart
        ? (currentTime >= lightStart && currentTime < darkStart)
        : (currentTime >= lightStart || currentTime < darkStart);
      targetTheme = isDaytime ? (cfg.lightThemeId || 'minimal') : (cfg.darkThemeId || 'nordic');
    }
    return targetTheme;
  }, []);

  const [resolvedTheme, setResolvedTheme] = useState(() => computeTargetTheme(themeConfig));

  useEffect(() => {
    const evaluateTheme = () => {
      const targetTheme = computeTargetTheme(themeConfig);
      document.body.setAttribute('data-theme', targetTheme);
      setResolvedTheme(targetTheme);
    };

    evaluateTheme();
    const interval = setInterval(evaluateTheme, 30000);
    const mq = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
    const onMqChange = () => evaluateTheme();
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', onMqChange);
      else if (mq.addListener) mq.addListener(onMqChange);
    }
    return () => {
      clearInterval(interval);
      if (mq) {
        if (mq.removeEventListener) mq.removeEventListener('change', onMqChange);
        else if (mq.removeListener) mq.removeListener(onMqChange);
      }
    };
  }, [themeConfig, computeTargetTheme]);

  const updateThemeConfig = (patch) => {
    setThemeConfig(prev => {
      const updated = { ...prev, ...patch };
      localStorage.setItem('synctodo_theme_config_v2', JSON.stringify(updated));
      return updated;
    });
  };

  const applyThemeDirectly = (themeId) => {
    document.body.setAttribute('data-theme', themeId);
    setResolvedTheme(themeId);
    updateThemeConfig({ activeThemeId: themeId });
  };

  const activeAppliedTheme = resolvedTheme || themeConfig?.activeThemeId || 'nordic';
  const isDarkTheme = (ALL_THEMES.find(t => t.id === activeAppliedTheme)?.type || 'dark') !== 'light';

  useEffect(() => {
    const onResize = () => {
      const nextWidth = window.innerWidth;
      const nextHeight = window.innerHeight;
      setDeviceType(detectDeviceType());
      setViewportSize({ width: nextWidth, height: nextHeight });
      if (nextWidth >= 780) {
        setIsCompactSidebarOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const unsubscribe = syncEngine.subscribe((state) => {
      setSyncState({ ...state });
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    // Lock out accidental taps landing on cards during cold start on phones
    if (deviceTypeRef.current === 'phone') {
      triggerClickLockout(900);
      setSelectedTodoId(null);
    }

    const isTextInputElement = (el) => {
      if (!el || !(el instanceof Element)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = (el.type || 'text').toLowerCase();
        return ['text', 'search', 'url', 'email', 'password', 'tel', 'number'].includes(type);
      }
      return false;
    };

    const updateLastActiveInput = (el) => {
      if (!isTextInputElement(el)) return;
      lastActiveInputRef.current = {
        el,
        start: typeof el.selectionStart === 'number' ? el.selectionStart : null,
        end: typeof el.selectionEnd === 'number' ? el.selectionEnd : null,
        dir: el.selectionDirection || 'none',
        timestamp: Date.now()
      };
    };

    const restoreInputFocus = () => {
      if (deviceTypeRef.current === 'phone') return;
      const saved = lastActiveInputRef.current;
      if (!saved || !saved.el || !document.contains(saved.el)) {
        return;
      }

      // If user has deliberately focused another interactive element inside the page, do not steal focus
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) {
        if (active === saved.el) {
          if (
            typeof saved.start === 'number' &&
            typeof saved.end === 'number' &&
            typeof saved.el.setSelectionRange === 'function'
          ) {
            try {
              if (saved.el.selectionStart !== saved.start || saved.el.selectionEnd !== saved.end) {
                saved.el.setSelectionRange(saved.start, saved.end, saved.dir || 'none');
              }
            } catch (_) {}
          }
          return;
        }
        return;
      }

      try {
        saved.el.focus({ preventScroll: true });
        if (
          typeof saved.start === 'number' &&
          typeof saved.end === 'number' &&
          typeof saved.el.setSelectionRange === 'function'
        ) {
          saved.el.setSelectionRange(saved.start, saved.end, saved.dir || 'none');
        }
      } catch (_) {}
    };

    const handleResume = () => {
      if (deviceTypeRef.current === 'phone') {
        appResumeTimeRef.current = Date.now();
        triggerClickLockout(700);
      } else {
        restoreInputFocus();
        setTimeout(restoreInputFocus, 20);
        setTimeout(restoreInputFocus, 80);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResume();
      }
    };

    const onFocusIn = (e) => {
      if (isTextInputElement(e.target)) {
        updateLastActiveInput(e.target);
      }
    };

    const onSelectionChange = () => {
      const active = document.activeElement;
      if (isTextInputElement(active)) {
        updateLastActiveInput(active);
      }
    };

    const onWindowBlur = () => {
      const active = document.activeElement;
      if (isTextInputElement(active)) {
        updateLastActiveInput(active);
      }
    };

    const onPointerDown = (e) => {
      if (!isTextInputElement(e.target) && !e.target.closest('input, textarea')) {
        // If clicking inside the quick-add form or on quick-add controls, keep reference
        if (e.target.closest('form') && quickAddInputRef.current && e.target.closest('form').contains(quickAddInputRef.current)) {
          return;
        }
        lastActiveInputRef.current = null;
      }
    };

    const onWindowKeyDown = (e) => {
      if (e.key === 'Escape') {
        lastActiveInputRef.current = null;
        return;
      }

      // If on laptop/desktop, activeElement is body/html, and user presses a printable character key,
      // refocus the active input immediately so the character is typed into the input
      if (
        deviceTypeRef.current !== 'phone' &&
        (document.activeElement === document.body || document.activeElement === document.documentElement)
      ) {
        if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key.length === 1) {
          restoreInputFocus();
        }
      }
    };

    const onWindowKeyUp = (e) => {
      if (
        deviceTypeRef.current !== 'phone' &&
        (document.activeElement === document.body || document.activeElement === document.documentElement)
      ) {
        // When releasing Meta, Shift, Control, Alt, or Space (e.g. after Win+Space or Alt+Tab)
        if (['Meta', 'Shift', 'Control', 'Alt', 'OS', ' '].includes(e.key)) {
          restoreInputFocus();
          setTimeout(restoreInputFocus, 20);
        }
      }
    };

    window.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', handleResume);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('keyup', onWindowKeyUp);

    try {
      const params = new URLSearchParams(window.location.search);
      const urlView = params.get('view');
      const urlList = params.get('list');
      const urlSearch = params.get('search');
      const urlFocus = params.get('focus');
      if (urlView) setActiveView(urlView);
      if (urlList) {
        setActiveView('list');
        setSelectedListId(urlList);
      }
      if (urlSearch) setSearchQuery(urlSearch);
      if (urlFocus) {
        setTimeout(() => quickAddInputRef.current?.focus(), 400);
      }
    } catch {}

    return () => {
      window.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('keyup', onWindowKeyUp);
    };
  }, []);

  const [todayStr, setTodayStr] = useState(() => getLogicalDateStr(new Date(), dayStartHour));

  useEffect(() => {
    const refreshToday = () => {
      const next = getLogicalDateStr(new Date(), dayStartHour);
      setTodayStr(prev => (prev === next ? prev : next));
    };
    refreshToday();
    const timer = setInterval(refreshToday, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') refreshToday();
    };
    window.addEventListener('focus', refreshToday);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshToday);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [dayStartHour]);

  // Unfinished tasks manually placed in an earlier day's My Day (overdue due-date tasks now enter My Day automatically)
  const overdueTasks = syncState.todos.filter(t => isTodoLeftoverFromEarlier(t, todayStr));

  // Filter Todos based on active view and filters
  const filteredTodos = syncState.todos.filter(todo => {
    if (todo.deletedAt) return false;

    if (searchQuery.trim()) {
      // Global search across all lists & tasks
    } else {
      if (activeView === 'today') {
        if (!todo.completed) {
          // Active task belongs in My Day if due today/overdue (and not excluded) OR planned for today
          if (!isTodoInMyDay(todo, todayStr)) return false;
        } else {
          // Completed task belongs in today's My Day ONLY if it was completed on today's logical date
          const completedToday = todo.completedAt
            ? isSameLogicalDay(todo.completedAt, todayStr, dayStartHour)
            : (todo.plannedDate === todayStr || todo.dueDate === todayStr);
          if (!completedToday) return false;
        }
      } else if (activeView === 'all' || activeView === 'backlog') {
        // Show all tasks
      } else if (activeView === 'list' || activeView === 'projects') {
        if (selectedListId && todo.listId !== selectedListId) return false;
      } else if (activeView === 'recurring') {
        if (!todo.recurrence || todo.recurrence === 'none') return false;
      } else if (activeView === 'handwriting') {
        if (!todo.handwriting) return false;
      } else if (activeView === 'analytics') {
        return false;
      }
    }

    if (filterRecurring && (!todo.recurrence || todo.recurrence === 'none')) return false;
    if (filterHandwriting && !todo.handwriting) return false;

    if (filterStatus === 'active' && todo.completed) return false;
    if (filterStatus === 'completed' && !todo.completed) return false;

    if (filterPriority !== 'all' && todo.priority !== filterPriority) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchTitle = (todo.title || '').toLowerCase().includes(q);
      const matchNotes = (todo.notes || '').toLowerCase().includes(q);
      if (!matchTitle && !matchNotes) return false;
    }

    return true;
  });

  const priorityWeight = { high: 3, medium: 2, low: 1 };
  const currentPinContext = getCurrentPinContext();
  const isMyDayView = activeView === 'today' && !searchQuery.trim();
  const getDisplayOrder = (t) => (isMyDayView && typeof t.myDayOrder === 'number') ? t.myDayOrder : t.order;
  const compareDisplayOrder = (a, b) => {
    const orderA = getDisplayOrder(a);
    const orderB = getDisplayOrder(b);
    const hasOrderA = typeof orderA === 'number';
    const hasOrderB = typeof orderB === 'number';
    if (hasOrderA && hasOrderB) {
      if (orderA !== orderB) return orderA - orderB;
    } else if (hasOrderA) {
      return -1;
    } else if (hasOrderB) {
      return 1;
    }
    return 0;
  };

  const sortedActive = filteredTodos
    .filter(t => !t.completed)
    .sort((a, b) => {
      const isPinnedA = isTodoPinnedInContext(a, currentPinContext);
      const isPinnedB = isTodoPinnedInContext(b, currentPinContext);
      if (isPinnedA !== isPinnedB) {
        return isPinnedA ? -1 : 1;
      }
      // When BOTH items are pinned in current context: order strictly determines ranking!
      if (isPinnedA && isPinnedB) {
        const orderCmp = compareDisplayOrder(a, b);
        if (orderCmp !== 0) return orderCmp;
        if (a.pinnedAt && b.pinnedAt && a.pinnedAt !== b.pinnedAt) {
          return b.pinnedAt - a.pinnedAt;
        }
      }
      // For unpinned items: respect sortByDate if enabled
      if (sortByDate) {
        const hasDateA = Boolean(a.dueDate);
        const hasDateB = Boolean(b.dueDate);
        if (hasDateA && hasDateB) {
          if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        } else if (hasDateA) {
          return -1;
        } else if (hasDateB) {
          return 1;
        }
      }
      const orderCmp = compareDisplayOrder(a, b);
      if (orderCmp !== 0) return orderCmp;
      const pw = (priorityWeight[b.priority] || 2) - (priorityWeight[a.priority] || 2);
      if (pw !== 0) return pw;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

  const sortedCompleted = filteredTodos
    .filter(t => t.completed)
    .sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0));

  sortedActiveRef.current = sortedActive;
  listsRef.current = syncState.lists;

  const moveTask = (todoId, direction) => {
    const currentIndex = sortedActive.findIndex(t => t.id === todoId);
    if (currentIndex === -1) return;

    const newItems = [...sortedActive];
    let targetIndex = currentIndex;
    if (direction === 'up' && currentIndex > 0) {
      targetIndex = currentIndex - 1;
    } else if (direction === 'down' && currentIndex < newItems.length - 1) {
      targetIndex = currentIndex + 1;
    } else {
      return;
    }

    if (sortByDate) {
      updateCurrentViewPref('sortByDate', false);
    }
    const [moved] = newItems.splice(currentIndex, 1);
    newItems.splice(targetIndex, 0, moved);

    const targetNeighbor = newItems[direction === 'up' ? targetIndex + 1 : targetIndex - 1];
    if (targetNeighbor) {
      const movedPinned = isTodoPinnedInContext(moved, currentPinContext);
      const neighborPinned = isTodoPinnedInContext(targetNeighbor, currentPinContext);
      if (movedPinned !== neighborPinned) {
        handleTogglePinTodo(moved, currentPinContext);
      }
    }

    const isSubsetFiltered = Boolean(filterRecurring || filterHandwriting || filterPriority !== 'all' || searchQuery.trim());
    syncEngine.reorderTodos(newItems.map(t => t.id), {
      preserveSlots: isSubsetFiltered,
      field: isMyDayView ? 'myDayOrder' : 'order'
    });
  };

  // ====================================================
  // UNIFIED SLOT-CENTER REORDERING ENGINE (Tasks & Lists)
  // With Smooth Continuous Auto-Scroll RAF Loop
  // ====================================================
  const autoScrollRafRef = useRef(null);
  const autoScrollSpeedRef = useRef(0);
  const autoScrollTargetRef = useRef(null);

  const findScrollParent = (el) => {
    let parent = el ? el.parentElement : null;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const style = window.getComputedStyle(parent);
      if (/(auto|scroll)/.test(style.overflowY)) {
        return parent;
      }
      parent = parent.parentElement;
    }
    return null;
  };

  const stopAutoScroll = () => {
    if (autoScrollRafRef.current) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
    autoScrollSpeedRef.current = 0;
    autoScrollTargetRef.current = null;
  };

  const checkAndRunAutoScroll = (scrollEl, clientY) => {
    if (!scrollEl) {
      stopAutoScroll();
      return;
    }

    const sRect = scrollEl.getBoundingClientRect();
    // Edge zone: minimum 56px, up to 90px (or 22% of container height)
    const edgeZone = Math.min(90, Math.max(56, sRect.height * 0.22));

    let speed = 0;
    if (clientY < sRect.top + edgeZone) {
      const dist = (sRect.top + edgeZone) - clientY;
      const ratio = Math.max(0, Math.min(1.8, dist / edgeZone));
      speed = -Math.round(ratio * 22 + 3); // -3px to -42px per frame
    } else if (clientY > sRect.bottom - edgeZone) {
      const dist = clientY - (sRect.bottom - edgeZone);
      const ratio = Math.max(0, Math.min(1.8, dist / edgeZone));
      speed = Math.round(ratio * 22 + 3); // +3px to +42px per frame
    }

    autoScrollSpeedRef.current = speed;
    autoScrollTargetRef.current = scrollEl;

    if (speed !== 0) {
      if (!autoScrollRafRef.current) {
        const step = () => {
          const curSpeed = autoScrollSpeedRef.current;
          const target = autoScrollTargetRef.current;
          const isTaskActive = Boolean(taskDragRef.current && taskDragRef.current.active);
          const isListActive = Boolean(listDragRef.current && listDragRef.current.active);

          if (!target || curSpeed === 0 || (!isTaskActive && !isListActive)) {
            stopAutoScroll();
            return;
          }

          const prev = target.scrollTop;
          target.scrollTop += curSpeed;
          const didScroll = target.scrollTop !== prev;

          // Update drag slots dynamically while stationary pointer has content scrolling underneath
          if (isTaskActive) {
            updateTaskDrag(taskDragRef.current.currentY, true);
          } else if (isListActive) {
            updateListDrag(listDragRef.current.currentY, true);
          }

          if (didScroll && autoScrollSpeedRef.current !== 0) {
            autoScrollRafRef.current = requestAnimationFrame(step);
          } else {
            stopAutoScroll();
          }
        };
        autoScrollRafRef.current = requestAnimationFrame(step);
      }
    } else {
      stopAutoScroll();
    }
  };

  const startTaskDrag = (todo, index, clientY, cardEl) => {
    if (!cardEl || !todo) return;
    setSelectedTodoId(null);
    didDragRef.current = true;
    const rect = cardEl.getBoundingClientRect();
    const containerEl = cardEl.closest('[data-todo-list-container]') || document.querySelector('[data-todo-list-container]');
    const scrollEl = findScrollParent(containerEl) || scrollContainerRef.current;
    const cardEls = containerEl ? Array.from(containerEl.querySelectorAll('[data-todo-card][data-active-card="true"]')) : [];
    const itemHeights = cardEls.map(el => el.getBoundingClientRect().height || 60);
    const actualIndex = index >= 0 ? index : sortedActiveRef.current.findIndex(t => t.id === todo.id);
    const dragData = {
      active: true,
      id: todo.id,
      draggedIdx: actualIndex,
      dropIndex: actualIndex,
      draggedHeight: rect.height || 60,
      gap: 8,
      itemHeights,
      offsetY: clientY - rect.top,
      rect,
      containerEl,
      scrollEl,
      todo,
      currentY: clientY
    };
    taskDragRef.current = dragData;
    setTaskDrag({ ...dragData });
    setSwipedTodoId(null);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(20); } catch {}
    }
  };

  const updateTaskDrag = (clientY, isAutoScroll = false) => {
    const d = taskDragRef.current;
    if (!d || !d.active) return;

    if (!isAutoScroll) {
      d.currentY = clientY;
      const scrollEl = d.scrollEl || scrollContainerRef.current || findScrollParent(d.containerEl);
      checkAndRunAutoScroll(scrollEl, clientY);
    }

    // Direct DOM transform updates for 120fps hardware acceleration without triggering full React re-renders!
    if (taskDragFloatingRef.current) {
      taskDragFloatingRef.current.style.top = `${clientY - d.offsetY}px`;
    }

    const floatingTop = clientY - d.offsetY;
    const dragCenterY = floatingTop + d.draggedHeight / 2;
    const containerTop = d.containerEl ? d.containerEl.getBoundingClientRect().top : d.rect.top;
    const remainingHeights = d.itemHeights.filter((_, i) => i !== d.draggedIdx);
    const numSlots = remainingHeights.length + 1;

    let slotTop = containerTop;
    let bestSlot = d.dropIndex;
    let minDistance = Infinity;

    for (let k = 0; k < numSlots; k++) {
      const slotCenter = slotTop + d.draggedHeight / 2;
      const dist = Math.abs(dragCenterY - slotCenter);
      if (dist < minDistance) {
        minDistance = dist;
        bestSlot = k;
      }
      if (k < remainingHeights.length) {
        slotTop += remainingHeights[k] + d.gap;
      }
    }

    // Only update React state when the card actually changes destination slot!
    if (bestSlot !== d.dropIndex) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(8); } catch {}
      }
      d.dropIndex = bestSlot;
      setTaskDrag({ ...d });
    }
  };

  const endTaskDrag = () => {
    stopAutoScroll();
    const d = taskDragRef.current;
    if (!d || !d.active) return;
    taskDragRef.current = { active: false };

    didDragRef.current = true;
    if (dragTimeoutRef.current) clearTimeout(dragTimeoutRef.current);
    dragTimeoutRef.current = setTimeout(() => { didDragRef.current = false; }, 450);

    if (d.draggedIdx >= 0 && d.dropIndex >= 0) {
      const currentItems = [...sortedActiveRef.current];
      const actualFromIndex = currentItems.findIndex(t => t.id === d.id);
      if (actualFromIndex !== -1) {
        const targetIndex = Math.max(0, Math.min(d.dropIndex, currentItems.length - 1));
        if (actualFromIndex !== targetIndex) {
          if (sortByDate) {
            updateCurrentViewPref('sortByDate', false);
          }
          const [moved] = currentItems.splice(actualFromIndex, 1);
          currentItems.splice(targetIndex, 0, moved);

          // Pinned partition sync when dragging across boundaries
          const otherPinnedCount = currentItems.filter(t => t.id !== moved.id && isTodoPinnedInContext(t, currentPinContext)).length;
          const wasPinned = isTodoPinnedInContext(moved, currentPinContext);
          if (wasPinned && targetIndex > otherPinnedCount) {
            handleTogglePinTodo(moved, currentPinContext);
          } else if (!wasPinned && targetIndex < otherPinnedCount) {
            handleTogglePinTodo(moved, currentPinContext);
          }

          // Apply reorder in memory first so drop settles immediately in 0ms!
          const isSubsetFiltered = Boolean(filterRecurring || filterHandwriting || filterPriority !== 'all' || searchQuery.trim());
          syncEngine.reorderTodos(currentItems.map(t => t.id), {
            preserveSlots: isSubsetFiltered,
            field: isMyDayView ? 'myDayOrder' : 'order'
          });
        }
      }
    }
    setTaskDrag(null);
  };

  const getTaskDragOffset = (index) => {
    if (!taskDrag) return 0;
    const { draggedIdx, dropIndex, draggedHeight, gap } = taskDrag;
    if (index === draggedIdx || draggedIdx === dropIndex) return 0;
    const shift = draggedHeight + gap;
    if (draggedIdx < dropIndex) {
      if (index > draggedIdx && index <= dropIndex) return -shift;
    } else if (draggedIdx > dropIndex) {
      if (index >= dropIndex && index < draggedIdx) return shift;
    }
    return 0;
  };

  const startListDrag = (list, index, clientY, itemEl, gap = 4, source = 'sidebar') => {
    if (!itemEl || !list) return;
    handleItemTouchCancel();
    didDragRef.current = true;
    const rect = itemEl.getBoundingClientRect();
    const containerEl = itemEl.closest('[data-lists-container]');
    const scrollEl = findScrollParent(containerEl);
    const itemEls = containerEl ? Array.from(containerEl.querySelectorAll('[data-list-item]')) : [];
    const itemHeights = itemEls.map(el => el.getBoundingClientRect().height || 38);
    const actualIndex = index >= 0 ? index : listsRef.current.findIndex(l => l.id === list.id);
    const dragData = {
      active: true,
      id: list.id,
      draggedIdx: actualIndex,
      dropIndex: actualIndex,
      draggedHeight: rect.height || 38,
      gap,
      itemHeights,
      offsetY: clientY - rect.top,
      rect,
      containerEl,
      scrollEl,
      list,
      source,
      currentY: clientY
    };
    listDragRef.current = dragData;
    setListDrag({ ...dragData });
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(20); } catch {}
    }
  };

  const updateListDrag = (clientY, isAutoScroll = false) => {
    const d = listDragRef.current;
    if (!d || !d.active) return;

    if (!isAutoScroll) {
      d.currentY = clientY;
      const scrollEl = d.scrollEl || findScrollParent(d.containerEl);
      checkAndRunAutoScroll(scrollEl, clientY);
    }

    const floatingTop = clientY - d.offsetY;
    const dragCenterY = floatingTop + d.draggedHeight / 2;
    const containerTop = d.containerEl ? d.containerEl.getBoundingClientRect().top : d.rect.top;
    const remainingHeights = d.itemHeights.filter((_, i) => i !== d.draggedIdx);
    const numSlots = remainingHeights.length + 1;

    let slotTop = containerTop;
    let bestSlot = d.dropIndex;
    let minDistance = Infinity;

    for (let k = 0; k < numSlots; k++) {
      const slotCenter = slotTop + d.draggedHeight / 2;
      const dist = Math.abs(dragCenterY - slotCenter);
      if (dist < minDistance) {
        minDistance = dist;
        bestSlot = k;
      }
      if (k < remainingHeights.length) {
        slotTop += remainingHeights[k] + d.gap;
      }
    }

    if (bestSlot !== d.dropIndex && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(8); } catch {}
    }

    d.dropIndex = bestSlot;
    setListDrag({ ...d });
  };

  const endListDrag = () => {
    stopAutoScroll();
    const d = listDragRef.current;
    if (!d || !d.active) return;
    listDragRef.current = { active: false };

    didDragRef.current = true;
    if (dragTimeoutRef.current) clearTimeout(dragTimeoutRef.current);
    dragTimeoutRef.current = setTimeout(() => { didDragRef.current = false; }, 450);

    if (d.draggedIdx >= 0 && d.dropIndex >= 0) {
      const currentLists = [...listsRef.current];
      const actualFromIndex = currentLists.findIndex(l => l.id === d.id);
      if (actualFromIndex !== -1) {
        const targetIndex = Math.max(0, Math.min(d.dropIndex, currentLists.length - 1));
        if (actualFromIndex !== targetIndex) {
          const [moved] = currentLists.splice(actualFromIndex, 1);
          currentLists.splice(targetIndex, 0, moved);
          syncEngine.reorderLists(currentLists.map(l => l.id));
        }
      }
    }
    setListDrag(null);
  };

  const getListDragOffset = (index, source) => {
    if (!listDrag || listDrag.source !== source) return 0;
    const { draggedIdx, dropIndex, draggedHeight, gap } = listDrag;
    if (index === draggedIdx || draggedIdx === dropIndex) return 0;
    const shift = draggedHeight + gap;
    if (draggedIdx < dropIndex) {
      if (index > draggedIdx && index <= dropIndex) return -shift;
    } else if (draggedIdx > dropIndex) {
      if (index >= dropIndex && index < draggedIdx) return shift;
    }
    return 0;
  };

  const dragHandlersRef = useRef({
    startTaskDrag,
    updateTaskDrag,
    endTaskDrag,
    startListDrag,
    updateListDrag,
    endListDrag
  });
  dragHandlersRef.current = {
    startTaskDrag,
    updateTaskDrag,
    endTaskDrag,
    startListDrag,
    updateListDrag,
    endListDrag
  };

  useEffect(() => {
    const onMouseMove = (e) => {
      if (taskDragRef.current.active) {
        e.preventDefault();
        dragHandlersRef.current.updateTaskDrag(e.clientY);
        return;
      }
      if (listDragRef.current.active) {
        e.preventDefault();
        dragHandlersRef.current.updateListDrag(e.clientY);
        return;
      }
      const p = pendingPointerDragRef.current;
      if (p) {
        const dy = Math.abs(e.clientY - p.startY);
        const dx = Math.abs(e.clientX - p.startX);
        if (dy > 18 && dy > dx * 1.5 && e.buttons === 1) {
          pendingPointerDragRef.current = null;
          if (p.kind === 'task') {
            dragHandlersRef.current.startTaskDrag(p.todo, p.index, e.clientY, p.el);
          } else if (p.kind === 'list') {
            dragHandlersRef.current.startListDrag(p.list, p.index, e.clientY, p.el, p.gap, p.source);
          }
        }
      }
    };

    const onMouseUp = () => {
      pendingPointerDragRef.current = null;
      if (taskDragRef.current.active) dragHandlersRef.current.endTaskDrag();
      if (listDragRef.current.active) dragHandlersRef.current.endListDrag();
    };

    const onTouchMove = (e) => {
      if (taskDragRef.current.active) {
        if (e.cancelable) e.preventDefault();
        if (e.touches && e.touches[0]) dragHandlersRef.current.updateTaskDrag(e.touches[0].clientY);
        return;
      }
      if (listDragRef.current.active) {
        if (e.cancelable) e.preventDefault();
        if (e.touches && e.touches[0]) dragHandlersRef.current.updateListDrag(e.touches[0].clientY);
      }
    };

    const onTouchEnd = () => {
      pendingPointerDragRef.current = null;
      if (taskDragRef.current.active) dragHandlersRef.current.endTaskDrag();
      if (listDragRef.current.active) dragHandlersRef.current.endListDrag();
    };

    const onWindowBlur = () => {
      pendingPointerDragRef.current = null;
      if (taskDragRef.current.active) dragHandlersRef.current.endTaskDrag();
      if (listDragRef.current.active) dragHandlersRef.current.endListDrag();
    };

    window.addEventListener('mousemove', onMouseMove, { passive: false });
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      stopAutoScroll();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  const selectedTodo = syncState.todos.find(t => t.id === selectedTodoId && !t.deletedAt) || null;

  // Desktop Keyboard Shortcuts (/, N, Space, T, Delete, Alt+Up/Down, Escape)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\' && deviceTypeRef.current !== 'phone') {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        if (e.key === 'Escape') {
          e.target.blur();
          lastActiveInputRef.current = null;
          if (listContextMenu) setListContextMenu(null);
          if (editingList) setEditingList(null);
        }
        return;
      }

      const noMods = !e.ctrlKey && !e.metaKey && !e.altKey;
      const modalBlockingShortcuts = Boolean(
        showSettingsModal ||
        showThemeModal ||
        showPlannerModal ||
        showDevicesModal ||
        showCanvasModal ||
        showQuickAddCalendar ||
        showListsModal ||
        editingList ||
        (listsToDelete && listsToDelete.length > 0)
      );

      if (e.key === 'Escape') {
        setListContextMenu(null);
        setEditingList(null);
        setListsToDelete(null);
        setSelectedTodoId(null);
        setSwipedTodoId(null);
        setIsCompactSidebarOpen(false);
        setShowSettingsModal(false);
        setShowThemeModal(false);
        setShowPlannerModal(false);
        setShowDevicesModal(false);
        setShowListsModal(false);
        setShowCanvasModal(false);
        setShowQuickAddCalendar(false);
        setShowLeftoversPicker(false);
      } else if (modalBlockingShortcuts) {
        return;
      } else if (e.key === '[' && noMods && deviceTypeRef.current !== 'phone') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === '/' && noMods) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === 'n' || e.key === 'N') && noMods) {
        e.preventDefault();
        quickAddInputRef.current?.focus();
      } else if (selectedTodo) {
        if (e.key === ' ' && noMods && tag !== 'BUTTON' && tag !== 'A') {
          e.preventDefault();
          handleToggleTodoWithUndo(selectedTodo);
        } else if ((e.key === 't' || e.key === 'T') && noMods) {
          e.preventDefault();
          syncEngine.toggleTodoInMyDay(selectedTodo.id, todayStr);
        } else if ((e.key === 'p' || e.key === 'P') && noMods) {
          e.preventDefault();
          handleTogglePinTodo(selectedTodo);
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && noMods) {
          e.preventDefault();
          handleDeleteTodoWithUndo(selectedTodo);
        } else if (e.altKey && e.key === 'ArrowUp') {
          e.preventDefault();
          moveTask(selectedTodo.id, 'up');
        } else if (e.altKey && e.key === 'ArrowDown') {
          e.preventDefault();
          moveTask(selectedTodo.id, 'down');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Live Natural-Language Parsing on Quick-Add Input
  const parsedQuickAdd = parseNaturalTaskInput(newTitle, syncState.lists, todayStr);

  // Inline Quick-Add Handwriting Strip handlers with High-DPI & S-Pen Button Eraser
  useEffect(() => {
    if (showInlinePenStrip && inlineCanvasRef.current) {
      const canvas = inlineCanvasRef.current;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) {
        const dpr = Math.max(2.5, window.devicePixelRatio || 2);
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
  }, [showInlinePenStrip]);

  const inlineEraserActiveRef = useRef(false);

  useEffect(() => {
    const handleStylusEvent = (e) => {
      const action = e.detail?.action;
      if (action === 'down' || action === 'eraser_active') {
        inlineEraserActiveRef.current = true;
      } else if (action === 'up') {
        inlineEraserActiveRef.current = false;
      }
    };
    window.addEventListener('stylusbutton', handleStylusEvent);
    return () => window.removeEventListener('stylusbutton', handleStylusEvent);
  }, []);

  const isStylusEraser = (e) => {
    if (inlineEraserActiveRef.current) return true;
    if (!e) return false;
    const isPen = e.pointerType === 'pen' || e.pointerType === 'stylus' || (e.pointerType === 'touch' && ((e.buttons & 2) !== 0 || e.button === 2));
    const hasBarrelButtons = ((e.buttons & 2) !== 0) || ((e.buttons & 32) !== 0) || ((e.buttons & 4) !== 0);
    const hasBarrelButtonIndex = e.button === 2 || e.button === 5;
    const hasStylusModifier = (e.altKey || (e.ctrlKey && isPen));
    return Boolean(isPen && (hasBarrelButtons || hasBarrelButtonIndex || hasStylusModifier));
  };

  const getInlineCoords = (e) => {
    const canvas = inlineCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  const inlineLastPointRef = useRef(null);

  const handleInlinePointerDown = (e) => {
    const canvas = inlineCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const ctx = canvas.getContext('2d');
    const { x, y } = getInlineCoords(e);
    inlineDrawingRef.current = true;
    inlineLastPointRef.current = { x, y };
    setInlineHasInk(true);

    if (isStylusEraser(e)) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 26;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = e.pressure ? Math.max(2.5, e.pressure * 6) : 3.5;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };

  const handleInlinePointerMove = (e) => {
    if (!inlineDrawingRef.current) return;
    const canvas = inlineCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = getInlineCoords(e);
    const prev = inlineLastPointRef.current || { x, y };

    if (isStylusEraser(e)) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 26;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = e.pressure ? Math.max(2.5, e.pressure * 6) : 3.5;
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    inlineLastPointRef.current = { x, y };
  };

  const handleInlinePointerUp = (e) => {
    if (!inlineDrawingRef.current) return;
    inlineDrawingRef.current = false;
    inlineLastPointRef.current = null;
    const canvas = inlineCanvasRef.current;
    if (canvas) {
      if (e?.pointerId !== undefined) {
        try { canvas.releasePointerCapture?.(e.pointerId); } catch (_) {}
      }
      const ctx = canvas.getContext('2d');
      ctx.globalCompositeOperation = 'source-over';
      const cropped = cropCanvasInk(canvas);
      if (cropped) {
        setNewHandwriting(cropped);
        setNewHandwritingIsInline(true);
      } else {
        setNewHandwriting(null);
        setNewHandwritingIsInline(false);
        setInlineHasInk(false);
      }
    }
  };

  const clearInlineCanvas = () => {
    const canvas = inlineCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    inlineLastPointRef.current = null;
    setInlineHasInk(false);
    setNewHandwriting(null);
    setNewHandwritingIsInline(false);
  };

  // Add Task (incorporating natural language detections!)
  const handleAddTodo = (e) => {
    e.preventDefault();
    const domInputValue = quickAddInputRef.current?.value;
    const rawTitle = (typeof domInputValue === 'string' && domInputValue !== newTitle)
      ? domInputValue
      : newTitle;
    if (!rawTitle.trim() && !newHandwriting) return;

    const parsedInput = rawTitle === newTitle
      ? parsedQuickAdd
      : parseNaturalTaskInput(rawTitle, syncState.lists, todayStr);

    const inListView = (activeView === 'list' || activeView === 'projects') && selectedListId;
    const defaultList = inListView ? selectedListId : 'inbox';
    const targetList = parsedInput.detectedList ? parsedInput.detectedList.id : defaultList;
    const isMyDay = activeView === 'today' || parsedInput.detectedDate === todayStr;

    const isInline = newHandwritingIsInline === true || (!rawTitle.trim() && !!newHandwriting && newHandwritingIsInline !== false);
    const finalTitle = parsedInput.cleanTitle || (isInline ? '' : (newHandwriting ? 'Handwritten sketch' : rawTitle.trim()));
    const finalPriority = parsedInput.detectedPriority || newPriority;
    const finalDueDate = parsedInput.detectedDate || newDueDate || null;
    const finalRecurrence = parsedInput.detectedRecurrence || newRecurrence;
    const finalInterval = parsedInput.detectedRecurrence ? parsedInput.detectedInterval : newRecurrenceInterval;

    syncEngine.addTodo(
      finalTitle,
      targetList,
      finalPriority,
      finalDueDate,
      '',
      {
        inMyDay: isMyDay,
        plannedDate: isMyDay ? todayStr : null,
        reminderTime: parsedInput.detectedTime || null,
        recurrence: finalRecurrence,
        recurrenceInterval: finalInterval,
        handwriting: newHandwriting,
        isInlineHandwriting: isInline
      }
    );

    setNewTitle('');
    setNewDueDate('');
    setNewRecurrence('none');
    setNewRecurrenceInterval(1);
    setNewHandwriting(null);
    setNewHandwritingIsInline(false);
    if (inlineHasInk) clearInlineCanvas();
    setShowInlinePenStrip(false);

    if (deviceTypeRef.current === 'phone') {
      // On phone, cleanly dismiss soft keyboard and restore bottom nav right after adding
      dismissPhoneKeyboardNow();
    } else {
      // On laptop/desktop, keep quick add input focused after submitting a task
      setTimeout(() => {
        quickAddInputRef.current?.focus();
        if (quickAddInputRef.current) {
          lastActiveInputRef.current = {
            el: quickAddInputRef.current,
            start: 0,
            end: 0,
            dir: 'none',
            timestamp: Date.now()
          };
        }
      }, 10);
    }
  };

  // Carry forward yesterday's unfinished tasks (all or selective)
  const handleCarryForward = (subsetIds = null) => {
    const count = syncEngine.carryForwardUnfinished(
      subsetIds,
      dayStartHour,
      Array.isArray(subsetIds) ? { dismissUnselected: true } : {}
    );
    setShowLeftoversPicker(false);
    if (count > 0) {
      setCarryForwardNotice(`Carried forward ${count} task${count === 1 ? '' : 's'} to My Day!`);
      setTimeout(() => setCarryForwardNotice(null), 3500);
    }
  };

  // Dismiss earlier-day My Day leftovers and sync that dismissal across devices
  const handleDismissLeftovers = () => {
    syncEngine.dismissLeftovers(dayStartHour);
    setShowLeftoversPicker(false);
  };

  const handleOpenCanvas = (todoId = null, initialImg = null) => {
    setCanvasTargetTodoId(todoId);
    setCanvasInitialImage(initialImg);
    setShowCanvasModal(true);
  };

  const handleSaveCanvas = (dataUrl) => {
    if (canvasTargetTodoId) {
      syncEngine.updateTodo(canvasTargetTodoId, { handwriting: dataUrl, isInlineHandwriting: false });
    } else {
      setNewHandwriting(dataUrl);
      setNewHandwritingIsInline(false);
    }
    setShowCanvasModal(false);
  };

  // Progress Ring calculation for My Day
  const myDayTodos = syncState.todos.filter(t => {
    if (t.deletedAt) return false;
    if (!t.completed) {
      return isTodoInMyDay(t, todayStr);
    } else {
      return t.completedAt
        ? isSameLogicalDay(t.completedAt, todayStr, dayStartHour)
        : (t.plannedDate === todayStr || t.dueDate === todayStr);
    }
  });
  const myDayDoneCount = myDayTodos.filter(t => t.completed).length;
  const myDayTotalCount = myDayTodos.length;
  const myDayPct = myDayTotalCount > 0 ? Math.round((myDayDoneCount / myDayTotalCount) * 100) : 0;

  // Unified Sync Pill status
  const activePeerCount = syncState.p2pInfo?.activeP2PCount || 0;
  const pendingPairCount = syncState.p2pInfo?.pendingRequests?.length || 0;
  const isWsConnected = syncState.status === 'CONNECTED';
  const isSyncedLive = activePeerCount > 0 || isWsConnected;
  const isLandscapePhone = deviceType === 'phone' && window.innerWidth >= 560 && window.innerWidth > window.innerHeight;
  const isPhone = deviceType === 'phone';
  const viewportWidth = viewportSize.width;
  const viewportHeight = viewportSize.height;
  const isShortViewport = !isPhone && viewportHeight < 580;
  const isNarrowDesktop = !isPhone && viewportWidth < 780;
  const isCompactDesktop = !isPhone && viewportWidth < 680;
  const isSidebarOpen = isNarrowDesktop ? isCompactSidebarOpen : !isSidebarCollapsed;
  const dockedSidebarWidth = viewportWidth >= 1200 ? 236 : viewportWidth >= 960 ? 216 : 196;
  const activeDockedSidebarPx = (!isPhone && !isNarrowDesktop && !isSidebarCollapsed) ? dockedSidebarWidth : 0;
  const detailPanelWidth = viewportWidth >= 1280 ? 350 : viewportWidth >= 1024 ? 320 : 300;
  const isDetailOverlay = !isPhone && (viewportWidth - activeDockedSidebarPx - detailPanelWidth) < 420;
  const effectiveMainWidth = Math.max(
    300,
    viewportWidth - activeDockedSidebarPx - (!isPhone && selectedTodo && !isDetailOverlay ? detailPanelWidth : 0)
  );
  const isTightMain = isPhone || effectiveMainWidth < 560;
  const isTightQuickAdd = !isPhone && effectiveMainWidth < 560;

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      backgroundColor: 'var(--bg)',
      color: 'var(--text)',
      paddingTop: 'var(--sat)',
      paddingBottom: isPhone ? 'var(--sab)' : '0px',
      paddingLeft: isPhone ? 'var(--sal)' : '0px',
      paddingRight: isPhone ? 'var(--sar)' : '0px',
      overflow: 'hidden'
    }}>
      {/* ==================================================== */}
      {/* APP HEADER                                          */}
      {/* ==================================================== */}
      <header style={{
        height: isLandscapePhone ? '46px' : isPhone ? '54px' : isShortViewport ? '50px' : '58px',
        paddingLeft: 'max(12px, var(--sal))',
        paddingRight: 'max(12px, var(--sar))',
        paddingTop: 0,
        paddingBottom: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isPhone ? '8px' : '10px',
        backgroundColor: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
        boxShadow: 'var(--card-shadow)',
        flexShrink: 0,
        zIndex: 20,
        minWidth: 0
      }}>
        {/* Left: Sidebar Toggle, App Logo & Friendly Device Name Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isLandscapePhone ? '7px' : '9px', minWidth: 0, flexShrink: 0 }}>
          {!isPhone && (
            <button
              type="button"
              data-sidebar-toggle="true"
              onClick={toggleSidebar}
              aria-expanded={isSidebarOpen}
              aria-label={isSidebarOpen ? 'Collapse left sidebar' : 'Expand left sidebar'}
              title={isSidebarOpen ? 'Collapse sidebar ( [ or Ctrl+\\ )' : 'Expand sidebar ( [ or Ctrl+\\ )'}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9px',
                border: isSidebarOpen ? '1px solid var(--border-strong)' : '1px solid var(--border)',
                backgroundColor: isSidebarOpen ? 'var(--tag-bg)' : 'var(--surface-elevated)',
                color: isSidebarOpen ? 'var(--primary)' : 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
                transition: 'all 0.18s ease'
              }}
            >
              <Icon name="sidebar" size={16} />
            </button>
          )}
          <div style={{
            width: isLandscapePhone ? '28px' : isCompactDesktop ? '30px' : '32px',
            height: isLandscapePhone ? '28px' : isCompactDesktop ? '30px' : '32px',
            borderRadius: isLandscapePhone ? '8px' : '10px',
            background: 'var(--primary-gradient)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff',
            boxShadow: '0 2px 8px rgba(99, 102, 241, 0.4)',
            flexShrink: 0
          }}>
            <Icon name="check" size={isLandscapePhone ? 15 : 18} />
          </div>
          {(isPhone || viewportWidth >= 560) && (
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <h1 style={{ fontSize: isLandscapePhone ? '15px' : isPhone ? '16px' : isCompactDesktop ? '15.5px' : '17px', fontWeight: 800, margin: 0, letterSpacing: '-0.3px', color: 'var(--text)', whiteSpace: 'nowrap' }}>
                  SyncToDo
                </h1>
                {!isPhone && viewportWidth >= 880 && (
                  <span style={{
                    fontSize: '9.5px',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    backgroundColor: 'var(--tag-bg)',
                    color: 'var(--tag-text)',
                    fontWeight: 700,
                    whiteSpace: 'nowrap'
                  }}>
                    {syncEngine.deviceName || syncState.p2pInfo?.deviceName || deviceType}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Center: Responsive Search (Laptop/Tablet or wide landscape phone) */}
        {(!isPhone || (isLandscapePhone && viewportWidth >= 680)) && (
          <div style={{
            position: 'relative',
            flex: isLandscapePhone ? '0 0 200px' : '1 1 110px',
            maxWidth: isLandscapePhone ? '200px' : viewportWidth >= 1100 ? '320px' : '250px',
            minWidth: isLandscapePhone ? '160px' : '90px',
            display: 'flex',
            alignItems: 'center'
          }}>
            <input
              ref={searchInputRef}
              type="text"
              placeholder={isLandscapePhone ? "Search tasks..." : viewportWidth < 760 ? "Search (/)" : "Search tasks, notes ( / )..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => {
                if (deviceTypeRef.current === 'phone') {
                  cancelBlurInput();
                  setIsInputFocused(true);
                }
              }}
              onBlur={() => {
                if (deviceTypeRef.current === 'phone') {
                  scheduleBlurInput();
                }
              }}
              dir="auto"
              style={{
                width: '100%',
                minWidth: 0,
                padding: isLandscapePhone ? '5px 24px 5px 28px' : isPhone ? '8px 28px 8px 32px' : '7px 28px 7px 30px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text)',
                fontSize: isLandscapePhone ? '12px' : isPhone ? '16px' : '13px',
                outline: 'none',
                textAlign: 'start'
              }}
            />
            <span style={{ position: 'absolute', left: '8px', color: 'var(--text-muted)', display: 'flex', pointerEvents: 'none' }}>
              <Icon name="search" size={isLandscapePhone ? 12 : 14} />
            </span>
            {searchQuery && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setSearchQuery('')}
                style={{ position: 'absolute', right: '6px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
              >
                <Icon name="x" size={12} />
              </button>
            )}
          </div>
        )}

        {/* Right: Unified Sync Status Pill & Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isLandscapePhone ? '5px' : (isPhone || isCompactDesktop) ? '6px' : '8px', flexShrink: 0 }}>
          {/* Unified Sync Pill */}
          <button
            onClick={() => setShowDevicesModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              height: isLandscapePhone ? '30px' : 'auto',
              padding: isLandscapePhone ? '0 10px' : isPhone ? '5px 9px' : isCompactDesktop ? '5px 9px' : '6px 12px',
              borderRadius: '999px',
              border: pendingPairCount > 0
                ? '1.5px solid #10b981'
                : '1px solid var(--border)',
              backgroundColor: pendingPairCount > 0
                ? 'rgba(16, 185, 129, 0.15)'
                : 'var(--surface-elevated)',
              color: 'var(--text)',
              fontSize: isLandscapePhone ? '11px' : '11.5px',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
            title="Pair & sync devices on your Wi-Fi"
          >
            <span style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              backgroundColor: pendingPairCount > 0
                ? '#10b981'
                : activePeerCount > 0
                ? '#10b981'
                : isSyncedLive
                ? '#38bdf8'
                : '#f59e0b',
              boxShadow: activePeerCount > 0 ? '0 0 8px rgba(16,185,129,0.6)' : 'none',
              flexShrink: 0
            }} />
            <span>
              {isPhone
                ? (pendingPairCount > 0 ? `${pendingPairCount}` : activePeerCount > 0 ? `${activePeerCount} device${activePeerCount > 1 ? 's' : ''}` : 'Sync')
                : viewportWidth >= 1020
                ? (pendingPairCount > 0 ? `Pair Request (${pendingPairCount})` : activePeerCount > 0 ? `Synced · ${activePeerCount} device${activePeerCount > 1 ? 's' : ''}` : 'Pair Devices')
                : viewportWidth >= 680
                ? (pendingPairCount > 0 ? `Pair (${pendingPairCount})` : activePeerCount > 0 ? `${activePeerCount} synced` : 'Sync')
                : (pendingPairCount > 0 ? `Pair (${pendingPairCount})` : activePeerCount > 0 ? `${activePeerCount}` : 'Sync')}
            </span>
          </button>

          {/* Theme Modal Trigger */}
          <button
            onClick={() => setShowThemeModal(true)}
            style={{
              height: isLandscapePhone ? '30px' : 'auto',
              padding: isLandscapePhone ? '0 8px' : (isPhone || viewportWidth < 960) ? '6px 8px' : '6px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface-elevated)',
              color: 'var(--text)',
              fontSize: '11.5px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              whiteSpace: 'nowrap'
            }}
            title="Theme & Auto-Schedule"
          >
            <Icon name="palette" size={14} />
            {!isPhone && viewportWidth >= 960 && <span>Themes</span>}
          </button>

          {/* Settings & Calendars Modal Trigger */}
          <button
            onClick={() => setShowSettingsModal(true)}
            style={{
              height: isLandscapePhone ? '30px' : 'auto',
              padding: isLandscapePhone ? '0 8px' : (isPhone || viewportWidth < 960) ? '6px 8px' : '6px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface-elevated)',
              color: 'var(--text)',
              fontSize: '11.5px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              whiteSpace: 'nowrap'
            }}
            title="Settings & Calendars"
          >
            <Icon name="gear" size={14} />
            {!isPhone && viewportWidth >= 960 && <span>Settings</span>}
          </button>

          {/* Daily Planner Trigger (Only on Laptop/Tablet, phone has dedicated tab in bottom nav) */}
          {!isPhone && (
            <button
              onClick={() => setShowPlannerModal(true)}
              style={{
                padding: viewportWidth < 540 ? '6px 8px' : isCompactDesktop ? '6px 10px' : '6px 12px',
                borderRadius: '9px',
                border: 'none',
                background: 'var(--primary-gradient)',
                color: '#ffffff',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                whiteSpace: 'nowrap'
              }}
              title="Plan My Day from your lists"
            >
              <Icon name="sun" size={14} />
              {viewportWidth >= 640 ? <span>Plan Day</span> : viewportWidth >= 540 ? <span>Plan</span> : null}
            </button>
          )}
        </div>
      </header>

      {/* ==================================================== */}
      {/* MAIN WORKSPACE BODY                                  */}
      {/* ==================================================== */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>

        {/* Sidebar Navigation (Laptop & Tablet: Collapsible Docked Panel or Overlay Drawer) */}
        {!isPhone && (() => {
          const sidebarContent = (
            <>
              {/* Smart Views */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px 6px 8px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.6px' }}>
                    Smart Views
                  </span>
                  <button
                    type="button"
                    data-sidebar-inner-collapse="true"
                    onClick={() => isNarrowDesktop ? setIsCompactSidebarOpen(false) : toggleSidebar()}
                    title={isNarrowDesktop ? 'Close navigation drawer (Esc)' : 'Collapse left panel ( [ or Ctrl+\\ )'}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '6px',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '2px 4px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Icon name={isNarrowDesktop ? 'x' : 'chevLeft'} size={13} />
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {[
                    { id: 'today', icon: 'sun', label: 'My Day', count: syncState.todos.filter(t => !t.completed && !t.deletedAt && isTodoInMyDay(t, todayStr)).length },
                    { id: 'all', icon: 'list', label: 'All Tasks', count: syncState.todos.filter(t => !t.completed && !t.deletedAt).length },
                  ].map(v => {
                    const isActive = activeView === v.id;
                    return (
                      <button
                        key={v.id}
                        onClick={() => {
                          setActiveView(v.id);
                          setSelectedListId(null);
                          if (isNarrowDesktop) setIsCompactSidebarOpen(false);
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '8px 10px', borderRadius: '9px', border: 'none',
                          background: isActive ? 'var(--surface-elevated)' : 'transparent',
                          color: isActive ? 'var(--primary)' : 'var(--text)',
                          fontSize: '13px', fontWeight: isActive ? 700 : 500,
                          cursor: 'pointer', textAlign: 'left'
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Icon name={v.icon} size={15} /> {v.label}
                        </span>
                        <span style={{ fontSize: '11px', opacity: 0.7 }}>{v.count}</span>
                      </button>
                    );
                  })}
                  <button
                    onClick={() => {
                      setActiveView('analytics');
                      setSelectedListId(null);
                      if (isNarrowDesktop) setIsCompactSidebarOpen(false);
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '8px 10px', borderRadius: '9px', border: 'none',
                      background: activeView === 'analytics' ? 'var(--surface-elevated)' : 'transparent',
                      color: activeView === 'analytics' ? 'var(--primary)' : 'var(--text)',
                      fontSize: '13px', fontWeight: activeView === 'analytics' ? 700 : 500,
                      cursor: 'pointer', textAlign: 'left'
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Icon name="chart" size={15} /> Productivity Plots
                    </span>
                  </button>
                </div>
              </div>

              {/* User Lists */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px 6px 8px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.6px' }}>
                    My Lists
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    {listSelectMode ? (
                      <>
                        <button
                          onClick={handleSelectAllLists}
                          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}
                        >
                          All
                        </button>
                        <button
                          onClick={() => handleRequestDeleteLists(syncState.lists.filter(l => selectedListIds.has(l.id)))}
                          disabled={selectedListIds.size === 0}
                          style={{
                            background: selectedListIds.size > 0 ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
                            border: 'none',
                            borderRadius: '4px',
                            color: selectedListIds.size > 0 ? '#ef4444' : 'var(--text-muted)',
                            cursor: selectedListIds.size > 0 ? 'pointer' : 'default',
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 5px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                          title="Delete selected lists"
                        >
                          <Icon name="trash" size={11} /> {selectedListIds.size}
                        </button>
                        <button
                          onClick={handleExitListSelect}
                          style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '11px', fontWeight: 700 }}
                        >
                          Done
                        </button>
                      </>
                    ) : (
                      <>
                        {syncState.lists.some(l => l.id !== 'inbox') && (
                          <button
                            onClick={() => setListSelectMode(true)}
                            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}
                            title="Select lists to delete (or hold on any list)"
                          >
                            Select
                          </button>
                        )}
                        <button
                          onClick={() => setShowListsModal(true)}
                          style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '12px', fontWeight: 700 }}
                          title="Create or manage lists"
                        >
                          + New
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div
                  data-lists-container="sidebar"
                  style={{ display: 'flex', flexDirection: 'column', gap: '4px', position: 'relative' }}
                >
                  {syncState.lists.map((list, listIdx) => {
                    const count = syncState.todos.filter(t => !t.completed && !t.deletedAt && t.listId === list.id).length;
                    const isActive = activeView === 'list' && selectedListId === list.id;
                    const isSelected = selectedListIds.has(list.id);
                    const isSystem = list.id === 'inbox';
                    const listOffset = getListDragOffset(listIdx, 'sidebar');
                    const isBeingDragged = listDrag && listDrag.source === 'sidebar' && listDrag.id === list.id;

                    return (
                      <div
                        key={list.id}
                        data-list-item={list.id}
                        onTouchStart={(e) => {
                          lastListTouchTimeRef.current = Date.now();
                          if (e.touches && e.touches[0]) {
                            touchStartCoordRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                            isTouchScrollingRef.current = false;
                          }
                          handleItemTouchStart(list.id, isSystem);
                        }}
                        onTouchEnd={() => {
                          lastListTouchTimeRef.current = Date.now();
                          if (didDragRef.current || listDragRef.current.active) return;
                          handleItemTouchEnd(list.id, isSystem, () => {
                            setActiveView('list');
                            setSelectedListId(list.id);
                            if (isNarrowDesktop) setIsCompactSidebarOpen(false);
                          });
                        }}
                        onTouchMove={(e) => {
                          if (e.touches && e.touches[0] && touchStartCoordRef.current) {
                            const dx = Math.abs(e.touches[0].clientX - touchStartCoordRef.current.x);
                            const dy = Math.abs(e.touches[0].clientY - touchStartCoordRef.current.y);
                            if (dx > 7 || dy > 7) {
                              isTouchScrollingRef.current = true;
                              handleItemTouchCancel();
                            }
                          }
                        }}
                        onMouseDown={(e) => {
                          if (Date.now() - lastListTouchTimeRef.current < 650) return;
                          if (e.button !== 0) return;
                          handleItemTouchStart(list.id, isSystem);
                          if (!listSelectMode) {
                            pendingPointerDragRef.current = {
                              kind: 'list',
                              list,
                              index: listIdx,
                              startX: e.clientX,
                              startY: e.clientY,
                              el: e.currentTarget,
                              gap: 4,
                              source: 'sidebar'
                            };
                          }
                        }}
                        onMouseUp={(e) => {
                          if (Date.now() - lastListTouchTimeRef.current < 650) return;
                          if (e.button !== 0) return;
                          pendingPointerDragRef.current = null;
                          if (didDragRef.current || listDragRef.current.active) return;
                          handleItemTouchEnd(list.id, isSystem, () => {
                            setActiveView('list');
                            setSelectedListId(list.id);
                            if (isNarrowDesktop) setIsCompactSidebarOpen(false);
                          });
                        }}
                        onMouseLeave={handleItemTouchCancel}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleItemTouchCancel();
                          setListContextMenu({ x: e.clientX, y: e.clientY, list });
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '8px 10px', borderRadius: '9px',
                          border: isSelected ? '1px solid #ef4444' : '1px solid transparent',
                          background: isSelected ? 'rgba(239, 68, 68, 0.1)' : isActive ? 'var(--surface-elevated)' : 'transparent',
                          color: isSelected ? '#ef4444' : isActive ? 'var(--primary)' : 'var(--text)',
                          fontSize: '13px', fontWeight: isActive || isSelected ? 700 : 500,
                          cursor: 'pointer', textAlign: 'left',
                          userSelect: 'none', WebkitUserSelect: 'none',
                          transform: listOffset ? `translateY(${listOffset}px)` : 'none',
                          transition: listDrag ? 'transform 0.22s cubic-bezier(0.2, 0, 0, 1)' : 'background 0.15s ease, color 0.15s ease',
                          opacity: isBeingDragged ? 0 : 1,
                          visibility: isBeingDragged ? 'hidden' : 'visible',
                          pointerEvents: isBeingDragged ? 'none' : 'auto',
                          position: 'relative',
                          zIndex: 1
                        }}
                        title={isSystem ? 'Click to open, right-click to edit, or drag to reorder' : 'Click to open, right-click to edit/delete, or hold/drag to reorder'}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                          {!listSelectMode && (
                            <span
                              style={{
                                cursor: 'grab',
                                color: 'var(--text-muted)',
                                opacity: 0.45,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                touchAction: 'none',
                                padding: '2px',
                                flexShrink: 0
                              }}
                              title="Drag to reorder list"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                if (e.button !== 0) return;
                                const itemEl = e.currentTarget.closest('[data-list-item]');
                                if (itemEl) startListDrag(list, listIdx, e.clientY, itemEl, 4, 'sidebar');
                              }}
                              onTouchStart={(e) => {
                                e.stopPropagation();
                                if (!e.touches || !e.touches[0]) return;
                                const itemEl = e.currentTarget.closest('[data-list-item]');
                                if (itemEl) startListDrag(list, listIdx, e.touches[0].clientY, itemEl, 4, 'sidebar');
                              }}
                            >
                              <Icon name="grip" size={12} />
                            </span>
                          )}
                          {listSelectMode && (
                            !isSystem ? (
                              <span style={{
                                width: '16px', height: '16px', borderRadius: '50%',
                                border: isSelected ? '2px solid #ef4444' : '2px solid var(--border)',
                                backgroundColor: isSelected ? '#ef4444' : 'transparent',
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                color: '#ffffff', fontSize: '10px', fontWeight: 800, flexShrink: 0,
                                pointerEvents: 'none'
                              }}>
                                {isSelected ? '✓' : ''}
                              </span>
                            ) : (
                              <span style={{
                                width: '16px', height: '16px', borderRadius: '50%',
                                border: '1px dashed var(--border)',
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                color: 'var(--text-muted)', fontSize: '9px', flexShrink: 0,
                                opacity: 0.45, pointerEvents: 'none'
                              }} title="Default system list cannot be deleted">
                                🔒
                              </span>
                            )
                          )}
                          <span>{normalizeListIcon(list.icon)}</span>
                          <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', unicodeBidi: 'plaintext' }}>{list.name}</span>
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                          <span style={{ fontSize: '11px', opacity: 0.7 }}>{count}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          );

          if (isNarrowDesktop) {
            return (
              <>
                <div
                  data-sidebar-drawer-backdrop="true"
                  onClick={() => setIsCompactSidebarOpen(false)}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'rgba(0, 0, 0, 0.45)',
                    backdropFilter: 'blur(2px)',
                    zIndex: 44,
                    opacity: isCompactSidebarOpen ? 1 : 0,
                    pointerEvents: isCompactSidebarOpen ? 'auto' : 'none',
                    transition: 'opacity 0.2s ease'
                  }}
                />
                <aside
                  data-desktop-sidebar="drawer"
                  aria-hidden={!isCompactSidebarOpen}
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: 0,
                    width: 'min(260px, calc(100vw - 44px))',
                    backgroundColor: 'var(--bg-subtle)',
                    borderRight: '1px solid var(--border)',
                    boxShadow: isCompactSidebarOpen ? '14px 0 36px rgba(0, 0, 0, 0.45)' : 'none',
                    zIndex: 45,
                    padding: isShortViewport ? '12px 10px' : '16px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: isShortViewport ? '12px' : '16px',
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    transform: isCompactSidebarOpen ? 'translateX(0)' : 'translateX(-104%)',
                    pointerEvents: isCompactSidebarOpen ? 'auto' : 'none',
                    transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.24s ease'
                  }}
                >
                  {sidebarContent}
                </aside>
              </>
            );
          }

          return (
            <aside
              data-desktop-sidebar="docked"
              aria-hidden={isSidebarCollapsed}
              style={{
                width: isSidebarCollapsed ? '0px' : `${dockedSidebarWidth}px`,
                minWidth: 0,
                backgroundColor: 'var(--bg-subtle)',
                borderRight: isSidebarCollapsed ? 'none' : '1px solid var(--border)',
                overflow: 'hidden',
                flexShrink: 0,
                transition: 'width 0.24s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease'
              }}
            >
              <div style={{
                width: `${dockedSidebarWidth}px`,
                height: '100%',
                padding: isShortViewport ? '12px 10px' : '16px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: isShortViewport ? '12px' : '16px',
                overflowY: 'auto',
                overflowX: 'hidden',
                opacity: isSidebarCollapsed ? 0 : 1,
                transform: isSidebarCollapsed ? 'translateX(-14px)' : 'translateX(0)',
                pointerEvents: isSidebarCollapsed ? 'none' : 'auto',
                transition: 'opacity 0.18s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)'
              }}>
                {sidebarContent}
              </div>
            </aside>
          );
        })()}

        {/* Center Task Workspace */}
        <main
          ref={mainRef}
          onScroll={() => { if (mainRef.current) mainRef.current.scrollTop = 0; }}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--bg)',
            overflow: 'hidden',
            minWidth: 0,
            contain: 'paint'
          }}
        >
          {/* Sub-header / Filter Toolbar */}
          {(activeView !== 'analytics' || Boolean(searchQuery.trim())) && (
            <div style={{
              padding: isTightMain ? '10px 14px' : '14px 20px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              backgroundColor: 'var(--surface)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 auto' }}>
                {/* Progress Ring on My Day */}
                {activeView === 'today' && (
                  <div style={{ position: 'relative', width: '44px', height: '44px', flexShrink: 0 }} title={`${myDayPct}% completed today`}>
                    <svg width="44" height="44" viewBox="0 0 44 44" style={{ transform: 'rotate(-90deg)' }}>
                      <circle cx="22" cy="22" r="17.5" fill="none" stroke="var(--border)" strokeWidth="3.2" />
                      <circle
                        cx="22"
                        cy="22"
                        r="17.5"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeDasharray={`${(2 * Math.PI * 17.5).toFixed(2)}`}
                        strokeDashoffset={`${(2 * Math.PI * 17.5 * (1 - myDayPct / 100)).toFixed(2)}`}
                        style={{ transition: 'stroke-dashoffset 0.35s ease' }}
                      />
                    </svg>
                    <span style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: `${myDayDoneCount}/${myDayTotalCount}`.length > 5 ? '9px' : `${myDayDoneCount}/${myDayTotalCount}`.length > 4 ? '10px' : '11.5px',
                      fontWeight: 800,
                      color: 'var(--text)',
                      letterSpacing: '-0.2px'
                    }}>
                      {myDayDoneCount}/{myDayTotalCount}
                    </span>
                  </div>
                )}

                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: isPhone || isCompactDesktop ? '16px' : '18px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {searchQuery.trim() ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Icon name="search" size={18} style={{ color: 'var(--primary)' }} />
                        <span>Search: “{searchQuery}”</span>
                      </span>
                    ) : (
                      <>
                        {activeView === 'today' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <Icon name="sun" size={18} style={{ color: '#fbbf24' }} />
                              <span>My Day</span>
                            </span>
                            <span
                              style={{
                                fontSize: isPhone || isCompactDesktop ? '12px' : '13px',
                                fontWeight: 700,
                                color: 'var(--primary)',
                                backgroundColor: 'var(--tag-bg)',
                                border: '1px solid var(--border)',
                                padding: '2px 8px',
                                borderRadius: '8px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                whiteSpace: 'nowrap'
                              }}
                              title={`Current Date (${calendarType})`}
                            >
                              <Icon name="cal" size={13} />
                              <span>{formatDayDateHeader(todayStr, calendarType, 0)}</span>
                            </span>
                          </span>
                        )}
                        {activeView === 'all' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <Icon name="list" size={18} style={{ color: 'var(--primary)' }} /> All Tasks
                          </span>
                        )}
                        {activeView === 'list' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                            <span dir="auto" style={{ unicodeBidi: 'plaintext', wordBreak: 'break-word' }}>
                              {normalizeListIcon(syncState.lists.find(l => l.id === selectedListId)?.icon) || '📁'}{' '}
                              {syncState.lists.find(l => l.id === selectedListId)?.name || 'List'}
                            </span>
                            {selectedListId && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const currList = syncState.lists.find(l => l.id === selectedListId);
                                    if (currList) setEditingList(currList);
                                  }}
                                  title="Edit list name, icon & color"
                                  style={{
                                    background: 'var(--tag-bg, rgba(99, 102, 241, 0.1))',
                                    border: '1px solid var(--border, rgba(99, 102, 241, 0.25))',
                                    borderRadius: '6px',
                                    color: 'var(--primary, #6366f1)',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    padding: '2px 8px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    whiteSpace: 'nowrap'
                                  }}
                                >
                                  <Icon name="pen" size={11} /> Edit List
                                </button>
                                {selectedListId !== 'inbox' && (
                                  <button
                                    type="button"
                                    onClick={() => handleRequestDeleteLists(syncState.lists.filter(l => l.id === selectedListId))}
                                    title="Delete this list"
                                    style={{
                                      background: 'rgba(239, 68, 68, 0.1)',
                                      border: '1px solid rgba(239, 68, 68, 0.25)',
                                      borderRadius: '6px',
                                      color: '#ef4444',
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      padding: '2px 8px',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      whiteSpace: 'nowrap'
                                    }}
                                  >
                                    <Icon name="trash" size={11} /> Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </h2>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {sortedActive.length} active{sortedCompleted.length > 0 ? ` · ${sortedCompleted.length} completed` : ''}
                  </span>
                </div>
              </div>

              {/* Filter Chips & Sort Controls */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  onClick={toggleSortByDate}
                  title={sortByDate ? 'Sorted chronologically by Due Date (earliest first) — click to disable' : 'Sort tasks by Due Date (off by default)'}
                  style={{
                    padding: deviceType === 'phone' ? '5px 8px' : '5px 10px',
                    borderRadius: '999px',
                    border: sortByDate ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                    backgroundColor: sortByDate ? 'var(--tag-bg)' : 'transparent',
                    color: sortByDate ? 'var(--primary)' : 'var(--text-muted)',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Icon name="sortDate" size={13} />
                  <span>{sortByDate ? 'By Date ✓' : 'By Date'}</span>
                </button>

                <button
                  onClick={() => setFilterRecurring(!filterRecurring)}
                  style={{
                    padding: '5px 10px', borderRadius: '999px',
                    border: '1px solid var(--border)',
                    backgroundColor: filterRecurring ? 'var(--tag-bg)' : 'transparent',
                    color: filterRecurring ? 'var(--primary)' : 'var(--text-muted)',
                    fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', gap: '4px'
                  }}
                >
                  <Icon name="repeat" size={12} /> Recurring
                </button>

                <button
                  onClick={() => setFilterHandwriting(!filterHandwriting)}
                  style={{
                    padding: '5px 10px', borderRadius: '999px',
                    border: '1px solid var(--border)',
                    backgroundColor: filterHandwriting ? 'var(--tag-bg)' : 'transparent',
                    color: filterHandwriting ? 'var(--primary)' : 'var(--text-muted)',
                    fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', gap: '4px'
                  }}
                >
                  <Icon name="pen" size={12} /> Stylus
                </button>

                <StyledSelect
                  value={filterPriority}
                  onChange={setFilterPriority}
                  deviceType={deviceType}
                  modalTitle="Filter by Priority"
                  headerIcon="flag"
                  testId="filter-priority-select"
                  options={[
                    { value: 'all', label: 'All Priorities' },
                    { value: 'high', label: 'High Priority', dotColor: '#ef4444', color: '#ef4444' },
                    { value: 'medium', label: 'Medium', dotColor: '#f59e0b' },
                    { value: 'low', label: 'Low', dotColor: '#38bdf8' }
                  ]}
                  buttonStyle={{
                    padding: '5px 10px',
                    borderRadius: '999px',
                    border: '1px solid var(--border)',
                    backgroundColor: filterPriority !== 'all' ? 'var(--tag-bg)' : 'transparent',
                    color: filterPriority !== 'all' ? 'var(--primary)' : 'var(--text-muted)',
                    fontSize: '11px',
                    fontWeight: 600
                  }}
                />
              </div>
            </div>
          )}

          {/* Upgraded Leftovers / Yesterday Carry-Forward Banner */}
          {activeView === 'today' && overdueTasks.length > 0 && (
            <div style={{
              margin: '12px 16px 0 16px',
              padding: '12px 16px',
              borderRadius: '14px',
              backgroundColor: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '32px', height: '32px', borderRadius: '9px',
                    background: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                  }}>
                    <Icon name="clock" size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#f59e0b' }}>
                      {overdueTasks.length} unfinished task{overdueTasks.length > 1 ? 's' : ''} from earlier
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Bring them into today's focus or pick which ones to carry forward
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    onClick={() => handleCarryForward(null)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#f59e0b',
                      color: '#0f172a',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    Bring all
                  </button>
                  <button
                    onClick={() => {
                      if (!showLeftoversPicker) {
                        setSelectedLeftoverIds(new Set(overdueTasks.map(t => t.id)));
                      }
                      setShowLeftoversPicker(!showLeftoversPicker);
                    }}
                    style={{
                      padding: '6px 11px',
                      borderRadius: '8px',
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Choose…
                  </button>
                  <button
                    onClick={handleDismissLeftovers}
                    style={{
                      padding: '6px 8px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-muted)',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              {showLeftoversPicker && (
                <div style={{
                  paddingTop: '8px',
                  borderTop: '1px solid rgba(245, 158, 11, 0.25)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  {overdueTasks.map((t) => {
                    const checked = selectedLeftoverIds.has(t.id);
                    return (
                      <label
                        key={t.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          background: 'var(--surface)',
                          fontSize: '12.5px',
                          cursor: 'pointer'
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedLeftoverIds(prev => {
                              const next = new Set(prev);
                              if (next.has(t.id)) next.delete(t.id);
                              else next.add(t.id);
                              return next;
                            });
                          }}
                        />
                        <span style={{ flex: 1, fontWeight: 600 }}><BidiTaskTitle title={t.title} /></span>
                        {t.dueDate && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t.dueDate}</span>}
                      </label>
                    );
                  })}
                  {(() => {
                    const validSelectedLeftovers = overdueTasks
                      .filter(t => selectedLeftoverIds.has(t.id))
                      .map(t => t.id);
                    return (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                        <button
                          onClick={() => handleCarryForward(validSelectedLeftovers)}
                          disabled={validSelectedLeftovers.length === 0}
                          style={{
                            padding: '6px 14px',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'var(--primary)',
                            color: '#fff',
                            fontSize: '12px',
                            fontWeight: 700,
                            opacity: validSelectedLeftovers.length > 0 ? 1 : 0.5,
                            cursor: validSelectedLeftovers.length > 0 ? 'pointer' : 'default'
                          }}
                        >
                          Bring Selected ({validSelectedLeftovers.length})
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {carryForwardNotice && (
            <div style={{
              margin: '10px 16px 0 16px',
              padding: '8px 14px',
              borderRadius: '8px',
              backgroundColor: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid #10b981',
              color: '#10b981',
              fontSize: '12px',
              fontWeight: 600
            }}>
              ✓ {carryForwardNotice}
            </div>
          )}

          {/* View Content Area */}
          <div
            ref={scrollContainerRef}
            onScroll={(e) => {
              const top = e.currentTarget.scrollTop;
              viewScrollMap.current[currentViewKey] = top;
              try {
                localStorage.setItem('synctodo_scroll_positions_v1', JSON.stringify(viewScrollMap.current));
              } catch (_) {}
            }}
            style={{ flex: 1, overflowY: 'auto', padding: isTightMain ? '12px' : '16px 20px' }}
          >
            {activeView === 'analytics' && !searchQuery.trim() ? (
              <AnalyticsDashboard
                todos={syncState.todos}
                lists={syncState.lists}
                onClose={() => setActiveView('today')}
              />
            ) : (() => {
              const renderTodoCard = (todo, isCompleted = false, index = -1, groupLength = 0) => {
                const listObj = syncState.lists.find(l => l.id === todo.listId);
                const isSelected = selectedTodoId === todo.id;
                const isSwipedOpen = swipedTodoId === todo.id;
                const isSwipingLeft = (activeSwipe?.id === todo.id && activeSwipe?.dir === 'left') || isSwipedOpen;
                const isCompleting = Boolean(completingTodoIds[todo.id]);
                const isSwipingRight = (activeSwipe?.id === todo.id && activeSwipe?.dir === 'right') || isCompleting;
                const isLastInGroup = groupLength > 0 ? index === groupLength - 1 : false;
                const isPinned = isTodoPinnedInContext(todo, currentPinContext);
                const steps = Array.isArray(todo.steps) ? todo.steps : [];
                const doneSteps = steps.filter(s => s.completed).length;

                const dragOffset = !isCompleted && index !== -1 ? getTaskDragOffset(index) : 0;
                const isCurrentlyDragged = !isCompleted && Boolean(taskDrag && taskDrag.id === todo.id);
                const isInlineNote = todo.isInlineHandwriting === true || (todo.isInlineHandwriting !== false && todo.handwriting && (!todo.title || todo.title === 'Handwritten task' || todo.title === 'Handwritten sketch' || todo.title.trim() === ''));

                return (
                  <div
                    key={todo.id}
                    data-todo-card={todo.id}
                    data-active-card={!isCompleted ? 'true' : 'false'}
                    onTouchStart={(e) => handleCardTouchStart(e, todo, isCompleted, index, isSwipedOpen)}
                    onTouchMove={(e) => handleCardTouchMove(e, todo)}
                    onTouchEnd={() => finishCardTouch(todo, isLastInGroup, false)}
                    onTouchCancel={() => finishCardTouch(todo, isLastInGroup, true)}
                    style={{
                      position: 'relative',
                      overflow: (isSwipedOpen || isSwipingLeft || isSwipingRight) ? 'hidden' : 'visible',
                      borderRadius: '12px',
                      touchAction: 'pan-y',
                      transform: dragOffset ? `translateY(${dragOffset}px)` : 'none',
                      transition: taskDrag ? 'transform 0.22s cubic-bezier(0.2, 0, 0, 1)' : 'none',
                      zIndex: isCurrentlyDragged ? 0 : 1,
                      opacity: isCurrentlyDragged ? 0 : 1,
                      visibility: isCurrentlyDragged ? 'hidden' : 'visible',
                      pointerEvents: isCurrentlyDragged ? 'none' : 'auto'
                    }}
                  >
                    {/* Right-Swipe Complete / Restore Backdrop behind card */}
                    {isSwipingRight && (
                      <div
                        data-swipe-complete-bg="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          borderRadius: '12px',
                          backgroundColor: isCompleting
                            ? (isCompleted ? '#3b82f6' : '#10b981')
                            : (isCompleted ? 'rgba(59, 130, 246, 0.16)' : 'rgba(16, 185, 129, 0.16)'),
                          color: isCompleting ? '#ffffff' : (isCompleted ? '#60a5fa' : '#10b981'),
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          paddingLeft: '18px',
                          zIndex: 1,
                          transition: 'background-color 0.15s ease, color 0.15s ease',
                          pointerEvents: 'none'
                        }}
                      >
                        <div
                          data-swipe-complete-badge="true"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            fontSize: '12.5px',
                            fontWeight: 800,
                            letterSpacing: '0.2px',
                            transition: 'transform 0.14s cubic-bezier(0.22, 1, 0.36, 1)',
                            transform: isCompleting ? 'scale(1.12)' : 'scale(0.84)'
                          }}
                        >
                          <span style={{
                            width: '26px',
                            height: '26px',
                            borderRadius: '50%',
                            background: 'rgba(255, 255, 255, 0.2)',
                            border: '1.5px solid currentColor',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}>
                            <Icon name={isCompleted ? 'undo' : 'check'} size={14} />
                          </span>
                          <span>{isCompleted ? 'Restore' : 'Done'}</span>
                        </div>
                      </div>
                    )}

                    {/* Reveal Actions behind card on Left Swipe (Phone/Touch) */}
                    {isSwipingLeft && (
                      <div style={{
                        position: 'absolute',
                        top: 0,
                        right: 0,
                        bottom: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        paddingRight: '10px',
                        zIndex: 1
                      }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSwipedTodoId(null);
                            handleTogglePinTodo(todo, currentPinContext);
                          }}
                          style={{
                            padding: '8px 11px',
                            borderRadius: '9px',
                            border: 'none',
                            background: isPinned ? '#3b82f6' : '#f59e0b',
                            color: isPinned ? '#ffffff' : '#0f172a',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Icon name={isPinned ? 'pin' : 'pinFilled'} size={12} />
                          <span>{isPinned ? 'Unpin' : 'Pin'}</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const tmrw = getTomorrowLogicalDateStr();
                            syncEngine.updateTodo(todo.id, { dueDate: tmrw, inMyDay: false, plannedDate: null, myDayExcludedDate: null });
                            setSwipedTodoId(null);
                          }}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '9px',
                            border: 'none',
                            background: '#fbbf24',
                            color: '#0f172a',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          Tomorrow
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSwipedTodoId(null);
                            handleDeleteTodoWithUndo(todo);
                          }}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '9px',
                            border: 'none',
                            background: '#ef4444',
                            color: '#ffffff',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    )}

                    <div
                      data-swipe-surface="true"
                      onClick={() => {
                        if (
                          isIgnoreClicksRef.current ||
                          didDragRef.current ||
                          Date.now() - lastSwipeActionTimeRef.current < 400 ||
                          Date.now() - appMountedTimeRef.current < 900 ||
                          Date.now() - appResumeTimeRef.current < 700
                        ) return;
                        if (isSwipedOpen) {
                          setSwipedTodoId(null);
                          return;
                        }
                        setSelectedTodoId(isSelected ? null : todo.id);
                      }}
                      onMouseDown={(e) => {
                        if (isCompleted || e.button !== 0) return;
                        if (e.target.closest('button')) return;
                        const cardEl = e.currentTarget.closest('[data-todo-card]');
                        if (cardEl) {
                          pendingPointerDragRef.current = {
                            kind: 'task',
                            todo,
                            index,
                            startX: e.clientX,
                            startY: e.clientY,
                            el: cardEl
                          };
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        padding: deviceType === 'phone' ? '12px' : '12px 14px',
                        borderRadius: '12px',
                        backgroundColor: isSelected
                          ? 'var(--surface-elevated)'
                          : isCompleted
                          ? 'var(--bg-subtle)'
                          : 'var(--surface)',
                        backgroundImage: (!isSelected && !isCompleted && isPinned)
                          ? (isDarkTheme
                              ? 'linear-gradient(rgba(245, 158, 11, 0.06), rgba(245, 158, 11, 0.06))'
                              : 'linear-gradient(rgba(245, 158, 11, 0.05), rgba(245, 158, 11, 0.05))')
                          : undefined,
                        border: isSelected
                          ? (isPinned ? '1.5px solid #f59e0b' : '1.5px solid var(--primary)')
                          : isCompleted
                          ? '1px dashed var(--border)'
                          : isPinned
                          ? '1px solid rgba(245, 158, 11, 0.38)'
                          : '1px solid var(--border)',
                        borderLeft: isPinned && !isCompleted
                          ? '3.5px solid #f59e0b'
                          : undefined,
                        boxShadow: isCompleted
                          ? 'none'
                          : isPinned
                          ? '0 2px 8px rgba(245, 158, 11, 0.08), var(--card-shadow)'
                          : 'var(--card-shadow)',
                        opacity: isCompleting ? 0.18 : (isCompleted && !isSwipingRight ? 0.72 : 1),
                        cursor: 'pointer',
                        gap: deviceType === 'phone' ? '10px' : '12px',
                        transform: isCompleting
                          ? 'translate3d(105%, 0, 0)'
                          : isSwipedOpen
                          ? 'translate3d(-220px, 0, 0)'
                          : 'translate3d(0, 0, 0)',
                        transition: isCompleting
                          ? 'transform 0.21s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.19s ease'
                          : 'background-color 0.18s ease, border-color 0.18s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
                        willChange: (isSwipingLeft || isSwipingRight) ? 'transform' : undefined,
                        position: 'relative',
                        zIndex: 2,
                        userSelect: 'none',
                        WebkitUserSelect: 'none'
                      }}
                    >
                      {/* Drag Grip (Supports Desktop Drag & Mobile Touch Drag) */}
                      {!isCompleted && (
                        <div
                          style={{
                            cursor: 'grab',
                            userSelect: 'none',
                            color: isCurrentlyDragged ? 'var(--primary)' : 'var(--text-muted)',
                            opacity: isCurrentlyDragged ? 1 : 0.45,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginTop: '2px',
                            touchAction: 'none',
                            padding: '4px 3px'
                          }}
                          title="Drag to reorder (or Alt+↑/↓)"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (e.button !== 0) return;
                            const cardEl = e.currentTarget.closest('[data-todo-card]');
                            if (cardEl) startTaskDrag(todo, index, e.clientY, cardEl);
                          }}
                          onTouchStart={(e) => {
                            e.stopPropagation();
                            if (!e.touches || !e.touches[0]) return;
                            const cardEl = e.currentTarget.closest('[data-todo-card]');
                            if (cardEl) startTaskDrag(todo, index, e.touches[0].clientY, cardEl);
                          }}
                        >
                          <Icon name="grip" size={14} />
                        </div>
                      )}

                      {/* Checkbox */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleTodoWithUndo(todo);
                        }}
                        title={isCompleted ? 'Mark active' : 'Mark done for today'}
                        style={{
                          width: '22px',
                          height: '22px',
                          minWidth: '22px',
                          borderRadius: '50%',
                          border: isCompleted
                            ? 'none'
                            : todo.priority === 'high'
                            ? '2px solid #ef4444'
                            : '2px solid var(--text-muted)',
                          background: isCompleted ? '#10b981' : 'transparent',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          marginTop: '2px',
                          boxShadow: isCompleted ? '0 2px 6px rgba(16, 185, 129, 0.35)' : 'none'
                        }}
                      >
                        {isCompleted && <Icon name="check" size={13} />}
                      </button>

                      {/* Title & Metadata */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: deviceType === 'phone' ? '14.5px' : '15px',
                          fontWeight: isCompleted ? 500 : 600,
                          lineHeight: 1.4,
                          color: isCompleted ? 'var(--text-muted)' : 'var(--text)',
                          textDecoration: isCompleted ? 'line-through' : 'none',
                          wordBreak: 'break-word'
                        }}>
                          {isInlineNote ? (
                            <HandwrittenTitle src={todo.handwriting} isCompleted={isCompleted} isDarkTheme={isDarkTheme} />
                          ) : (
                            <BidiTaskTitle title={todo.title} />
                          )}
                        </div>

                        {todo.notes && (
                          <div
                            dir={hasPersianChar(todo.notes) ? 'rtl' : 'ltr'}
                            style={{
                              fontSize: '12px',
                              color: 'var(--text-muted)',
                              marginTop: '3px',
                              lineHeight: 1.35,
                              display: '-webkit-box',
                              WebkitLineClamp: 1,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              unicodeBidi: 'plaintext',
                              textAlign: detectBidiDirection(todo.title) === 'rtl' ? 'right' : 'left'
                            }}
                          >
                            {todo.notes}
                          </div>
                        )}

                        {todo.handwriting && !isInlineNote && (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenCanvas(todo.id, todo.handwriting);
                            }}
                            style={{
                              marginTop: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '3px 8px',
                              borderRadius: '8px',
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border)',
                              cursor: 'pointer'
                            }}
                            title="View or edit sketch attachment"
                          >
                            <img
                              src={todo.handwriting}
                              alt="Handwriting attachment"
                              style={{
                                width: '36px',
                                height: '22px',
                                objectFit: 'contain',
                                borderRadius: '4px',
                                background: 'transparent',
                                filter: isDarkTheme ? 'invert(1) brightness(1.2)' : 'none'
                              }}
                            />
                            <span style={{ fontSize: '11px', color: 'var(--primary)', fontWeight: 700 }}>
                              Attachment
                            </span>
                          </div>
                        )}

                        {/* Clean Metadata Badges */}
                        <div style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '6px',
                          marginTop: '6px',
                          justifyContent: detectBidiDirection(todo.title) === 'rtl' ? 'flex-end' : 'flex-start'
                        }}>
                          {isPinned && !isCompleted && (
                            <span style={{
                              fontSize: '10.5px',
                              padding: '2px 7px',
                              borderRadius: '6px',
                              backgroundColor: 'rgba(245, 158, 11, 0.16)',
                              color: '#f59e0b',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}>
                              <Icon name="pinFilled" size={10} /> Pinned
                            </span>
                          )}

                          {listObj && (activeView !== 'list' || selectedListId !== listObj.id) && (
                            <span style={{
                              fontSize: '10.5px',
                              padding: '2px 7px',
                              borderRadius: '6px',
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-muted)',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              <span>{normalizeListIcon(listObj.icon)}</span> {listObj.name}
                            </span>
                          )}

                          {steps.length > 0 && (
                            <span style={{
                              fontSize: '10.5px',
                              padding: '2px 7px',
                              borderRadius: '6px',
                              backgroundColor: doneSteps === steps.length ? 'rgba(16, 185, 129, 0.14)' : 'var(--tag-bg)',
                              color: doneSteps === steps.length ? '#10b981' : 'var(--primary)',
                              fontWeight: 700
                            }}>
                              ✓ {doneSteps}/{steps.length}
                            </span>
                          )}

                          {!isCompleted && todo.priority === 'high' && (
                            <span style={{
                              fontSize: '10.5px', padding: '2px 7px', borderRadius: '6px',
                              background: 'rgba(239, 68, 68, 0.14)', color: '#ef4444', fontWeight: 700,
                              display: 'inline-flex', alignItems: 'center', gap: '3px'
                            }}>
                              <Icon name="flag" size={10} /> High
                            </span>
                          )}

                          {todo.dueDate && (
                            <span
                              dir={calendarType === 'gregorian' ? 'ltr' : 'rtl'}
                              style={{
                                fontSize: '10.5px', padding: '2px 7px', borderRadius: '6px',
                                background: (!isCompleted && todo.dueDate < todayStr) ? 'rgba(239, 68, 68, 0.14)' : 'var(--bg-subtle)',
                                color: (!isCompleted && todo.dueDate < todayStr) ? '#ef4444' : 'var(--text-muted)',
                                fontWeight: (!isCompleted && todo.dueDate < todayStr) ? 700 : 600,
                                display: 'inline-flex', alignItems: 'center', gap: '4px',
                                unicodeBidi: 'isolate'
                              }}
                            >
                              <Icon name="cal" size={11} />
                              <span style={{ unicodeBidi: 'isolate' }}>{formatDueDateBadge(todo.dueDate, todayStr, calendarType, showWeekdayInTasks)}</span>
                              {todo.reminderTime ? ` · ${todo.reminderTime}` : ''}
                            </span>
                          )}

                          {todo.recurrence && todo.recurrence !== 'none' && (
                            <span style={{
                              fontSize: '10.5px', padding: '2px 7px', borderRadius: '6px',
                              background: 'rgba(99, 102, 241, 0.14)', color: 'var(--primary)', fontWeight: 600,
                              display: 'inline-flex', alignItems: 'center', gap: '3px'
                            }}>
                              <Icon name="repeat" size={10} />
                              {todo.recurrence === 'custom' ? `Every ${todo.recurrenceInterval}d` : todo.recurrence}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Streamlined Right Quick Actions */}
                      {(() => {
                        const pinButton = !isCompleted ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePinTodo(todo, currentPinContext);
                            }}
                            title={isPinned ? 'Unpin task from top' : 'Pin task to top'}
                            aria-label={isPinned ? 'Unpin task' : 'Pin task'}
                            style={{
                              background: isPinned ? 'rgba(245, 158, 11, 0.16)' : 'transparent',
                              border: isPinned ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid transparent',
                              borderRadius: '7px',
                              color: isPinned ? '#f59e0b' : 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: '5px',
                              display: 'flex',
                              opacity: isPinned ? 1 : (deviceType === 'phone' ? 0.7 : 0.65),
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={(e) => {
                              if (!isPinned) {
                                e.currentTarget.style.opacity = '1';
                                e.currentTarget.style.color = '#f59e0b';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (!isPinned) {
                                e.currentTarget.style.opacity = deviceType === 'phone' ? '0.7' : '0.65';
                                e.currentTarget.style.color = 'var(--text-muted)';
                              }
                            }}
                          >
                            <Icon name={isPinned ? 'pinFilled' : 'pin'} size={15} />
                          </button>
                        ) : null;

                        const inMyDayToday = isTodoInMyDay(todo, todayStr);
                        const sunButton = (
                          <button
                            type="button"
                            data-action="toggle-my-day"
                            onClick={(e) => {
                              e.stopPropagation();
                              syncEngine.toggleTodoInMyDay(todo.id, todayStr);
                            }}
                            title={inMyDayToday ? 'Remove from My Day' : 'Add to My Day'}
                            aria-label={inMyDayToday ? 'Remove from My Day' : 'Add to My Day'}
                            style={{
                              background: inMyDayToday ? 'rgba(251,191,36,0.15)' : 'transparent',
                              border: inMyDayToday ? '1px solid rgba(251,191,36,0.4)' : '1px solid transparent',
                              borderRadius: '7px',
                              color: inMyDayToday ? '#fbbf24' : 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: '5px',
                              display: 'flex'
                            }}
                          >
                            <Icon name="sun" size={15} />
                          </button>
                        );

                        const trashButton = (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTodoWithUndo(todo);
                            }}
                            title="Delete task"
                            aria-label="Delete task"
                            style={{
                              background: 'transparent',
                              border: '1px solid transparent',
                              borderRadius: '7px',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: '5px',
                              display: 'flex',
                              opacity: 0.65
                            }}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        );

                        // On phone active cards, stack Sun neatly below [Pin][Trash] to preserve title width
                        const stackSunBelow = deviceType === 'phone' && !isCompleted;

                        return (
                          <div
                            data-todo-quick-actions="true"
                            style={{
                              display: 'flex',
                              flexDirection: stackSunBelow ? 'column' : 'row',
                              alignItems: stackSunBelow ? 'flex-end' : 'center',
                              gap: '4px',
                              flexShrink: 0
                            }}
                          >
                            {stackSunBelow ? (
                              <>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  {pinButton}
                                  {trashButton}
                                </div>
                                {sunButton}
                              </>
                            ) : (
                              <>
                                {pinButton}
                                {sunButton}
                                {trashButton}
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              };

              const hasNoTasks = sortedActive.length === 0 && sortedCompleted.length === 0;

              return (
                <div
                  data-todo-list-container="true"
                  onClick={(e) => {
                    if (!e.target.closest('[data-todo-card]') && !e.target.closest('button') && !e.target.closest('input')) {
                      setSelectedTodoId(null);
                      setSwipedTodoId(null);
                    }
                  }}
                  style={{ display: 'flex', flexDirection: 'column', gap: '8px', position: 'relative' }}
                >
                  {hasNoTasks ? (
                    <div style={{
                      textAlign: 'center',
                      padding: '44px 20px',
                      color: 'var(--text-muted)',
                      fontSize: '13px'
                    }}>
                      <div style={{
                        width: '48px', height: '48px', borderRadius: '16px',
                        background: 'var(--tag-bg)', color: 'var(--primary)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        margin: '0 auto 12px auto'
                      }}>
                        <Icon name="sparkles" size={24} />
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text)', marginBottom: '4px' }}>
                        All clear right now
                      </div>
                      <div>
                        Type below (e.g. <code>Call Alex tomorrow 6pm #Personal !high</code>) or tap <b>Plan Day</b>!
                      </div>
                    </div>
                  ) : (
                    <>
                      {sortedActive.map((todo, index) => renderTodoCard(todo, false, index, sortedActive.length))}

                      {sortedCompleted.length > 0 && (
                        <>
                          <div style={{
                            marginTop: sortedActive.length > 0 ? '18px' : '4px',
                            marginBottom: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '4px 6px'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{
                                width: '18px',
                                height: '18px',
                                borderRadius: '50%',
                                backgroundColor: 'rgba(16, 185, 129, 0.2)',
                                color: '#10b981',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}>
                                <Icon name="check" size={11} />
                              </span>
                              <span style={{
                                fontSize: '11.5px',
                                fontWeight: 800,
                                color: 'var(--text-muted)',
                                textTransform: 'uppercase',
                                letterSpacing: '0.6px'
                              }}>
                                Completed ({sortedCompleted.length})
                              </span>
                            </div>
                            <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border)', margin: '0 12px' }} />
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              Done for today
                            </span>
                          </div>

                          {sortedCompleted.map((todo, idx) => renderTodoCard(todo, true, idx, sortedCompleted.length))}
                        </>
                      )}
                    </>
                  )}
                </div>
              );
            })()}
          </div>

          {/* ==================================================== */}
          {/* NATURAL-LANGUAGE QUICK ADD & INLINE PEN BAR          */}
          {/* ==================================================== */}
          {activeView !== 'analytics' && (
            <form
              onSubmit={handleAddTodo}
              style={{
                padding: isTightMain ? '10px 12px' : '12px 20px',
                borderTop: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}
            >
              {/* Inline Pen / S-Pen Scribble Strip */}
              {showInlinePenStrip && (
                <div style={{
                  padding: '8px 10px',
                  borderRadius: '12px',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Icon name="pen" size={12} /> Handwrite directly with S-Pen / Stylus (or type title below)
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onPointerDown={markQuickAddActionPress}
                        onMouseDown={(e) => { markQuickAddActionPress(); e.preventDefault(); }}
                        onClick={clearInlineCanvas}
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onPointerDown={markQuickAddActionPress}
                        onMouseDown={(e) => { markQuickAddActionPress(); e.preventDefault(); }}
                        onClick={() => {
                          if (deviceTypeRef.current === 'phone') dismissPhoneKeyboardNow();
                          handleOpenCanvas(null, newHandwriting);
                        }}
                        style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Full Canvas ↗
                      </button>
                    </div>
                  </div>
                  <canvas
                    ref={inlineCanvasRef}
                    onPointerDown={handleInlinePointerDown}
                    onPointerMove={handleInlinePointerMove}
                    onPointerUp={handleInlinePointerUp}
                    onPointerCancel={handleInlinePointerUp}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    style={{
                      width: '100%',
                      height: '76px',
                      borderRadius: '8px',
                      backgroundColor: '#ffffff',
                      border: '1px dashed #cbd5e1',
                      touchAction: 'none',
                      cursor: 'crosshair'
                    }}
                  />
                </div>
              )}

              {/* Live Natural-Language Detection Preview Chips */}
              {parsedQuickAdd.hasDetections && (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    Smart Add:
                  </span>
                  {parsedQuickAdd.detectedList && (
                    <span style={{
                      fontSize: '11px', padding: '2px 8px', borderRadius: '999px',
                      background: 'var(--tag-bg)', color: 'var(--primary)', fontWeight: 700
                    }}>
                      {normalizeListIcon(parsedQuickAdd.detectedList.icon)} {parsedQuickAdd.detectedList.name}
                    </span>
                  )}
                  {parsedQuickAdd.detectedDateLabel && (
                    <span style={{
                      fontSize: '11px', padding: '2px 8px', borderRadius: '999px',
                      background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 700,
                      display: 'inline-flex', alignItems: 'center', gap: '4px'
                    }}>
                      <Icon name="cal" size={11} /> {parsedQuickAdd.detectedDateLabel}
                      {parsedQuickAdd.detectedTime ? ` at ${parsedQuickAdd.detectedTime}` : ''}
                    </span>
                  )}
                  {parsedQuickAdd.detectedPriority && (
                    <span style={{
                      fontSize: '11px', padding: '2px 8px', borderRadius: '999px',
                      background: parsedQuickAdd.detectedPriority === 'high' ? 'rgba(239, 68, 68, 0.15)' : 'var(--bg-subtle)',
                      color: parsedQuickAdd.detectedPriority === 'high' ? '#ef4444' : 'var(--text)',
                      fontWeight: 700
                    }}>
                      ! {parsedQuickAdd.detectedPriority.toUpperCase()}
                    </span>
                  )}
                  {parsedQuickAdd.detectedRecurrence && (
                    <span style={{
                      fontSize: '11px', padding: '2px 8px', borderRadius: '999px',
                      background: 'rgba(99, 102, 241, 0.15)', color: 'var(--primary)', fontWeight: 700
                    }}>
                      ↻ {parsedQuickAdd.detectedRecurrence === 'custom' ? `Every ${parsedQuickAdd.detectedInterval}d` : parsedQuickAdd.detectedRecurrence}
                    </span>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <input
                  ref={quickAddInputRef}
                  type="text"
                  placeholder={
                    activeView === 'today'
                      ? (isTightMain ? 'Add task...' : 'Add task (e.g. "Buy milk tomorrow 6pm #Shopping !high")...')
                      : activeView === 'list' && selectedListId
                      ? `Add task to ${syncState.lists.find(l => l.id === selectedListId)?.name || 'list'}...`
                      : (isTightMain ? 'Add a task...' : 'Add a task (supports #List, tomorrow, 6pm, !high, daily)...')
                  }
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onFocus={(e) => {
                    if (deviceType === 'phone' && isIgnoreClicksRef.current) {
                      e.target.blur();
                      return;
                    }
                    cancelBlurInput();
                    setIsInputFocused(true);
                    if (window.scrollY !== 0) window.scrollTo(0, 0);
                    if (document.body) document.body.scrollTop = 0;
                    if (mainRef.current) mainRef.current.scrollTop = 0;
                  }}
                  onBlur={() => {
                    scheduleBlurInput();
                    if (window.scrollY !== 0) window.scrollTo(0, 0);
                    if (document.body) document.body.scrollTop = 0;
                  }}
                  dir="auto"
                  autoCapitalize="sentences"
                  autoComplete="off"
                  style={{
                    flex: '1 1 180px',
                    minWidth: '130px',
                    padding: isPhone ? '12px 14px' : '10px 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text)',
                    fontSize: isPhone ? '16px' : '14px',
                    outline: 'none',
                    textAlign: 'start'
                  }}
                />

                <div style={{ display: 'flex', alignItems: 'center', gap: isTightQuickAdd ? '6px' : '8px', flexShrink: 0, marginLeft: 'auto' }}>
                {/* Due Date Button (Laptop / Tablet) */}
                {!isPhone && (
                  <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setShowQuickAddCalendar(true)}
                      title={newDueDate ? `Due: ${newDueDate} (click to change)` : 'Set task due date'}
                      style={{
                        padding: isTightQuickAdd ? '8px 9px' : '8px 11px',
                        borderRadius: '10px',
                        border: newDueDate ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                        backgroundColor: newDueDate ? 'var(--tag-bg)' : 'var(--surface-elevated)',
                        color: newDueDate ? 'var(--primary)' : 'var(--text-muted)',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <Icon name="cal" size={14} />
                      {(newDueDate || !isTightQuickAdd) && (
                        <span>
                          {newDueDate ? formatDueDateBadge(newDueDate, todayStr, calendarType, showWeekdayInTasks) : 'Due Date'}
                        </span>
                      )}
                    </button>
                    {newDueDate && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setNewDueDate('');
                        }}
                        title="Clear due date"
                        style={{
                          position: 'absolute',
                          right: '-5px',
                          top: '-4px',
                          width: '17px',
                          height: '17px',
                          borderRadius: '50%',
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          color: 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: 0,
                          zIndex: 2
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                )}

                {/* Priority Selector (Laptop / Tablet) */}
                {!isPhone && (
                  <StyledSelect
                    value={newPriority}
                    onChange={setNewPriority}
                    deviceType={deviceType}
                    modalTitle="Task Priority"
                    headerIcon="flag"
                    testId="quick-add-priority-select"
                    title="Set task priority"
                    leadingIcon={(
                      <Icon
                        name="flag"
                        size={12}
                        style={{
                          color: newPriority === 'high'
                            ? '#ef4444'
                            : newPriority === 'low'
                            ? '#38bdf8'
                            : 'var(--text-muted)'
                        }}
                      />
                    )}
                    options={[
                      { value: 'low', label: 'Low', dotColor: '#38bdf8' },
                      { value: 'medium', label: 'Medium', dotColor: '#f59e0b' },
                      { value: 'high', label: 'High', dotColor: '#ef4444', color: '#ef4444' }
                    ]}
                    buttonStyle={{
                      padding: '8px 10px',
                      borderRadius: '10px',
                      border: newPriority === 'high'
                        ? '1.5px solid #ef4444'
                        : newPriority === 'low'
                        ? '1.5px solid #38bdf8'
                        : '1px solid var(--border)',
                      backgroundColor: newPriority === 'high'
                        ? 'rgba(239, 68, 68, 0.12)'
                        : 'var(--surface-elevated)',
                      color: newPriority === 'high'
                        ? '#ef4444'
                        : newPriority === 'low'
                        ? '#38bdf8'
                        : 'var(--text)',
                      fontSize: '12px',
                      fontWeight: 700,
                      transition: 'all 0.15s ease'
                    }}
                  />
                )}

                {/* Inline Pen Strip Toggle */}
                <button
                  type="button"
                  onPointerDown={markQuickAddActionPress}
                  onMouseDown={(e) => { markQuickAddActionPress(); e.preventDefault(); }}
                  onClick={() => {
                    const nextShow = !showInlinePenStrip;
                    setShowInlinePenStrip(nextShow);
                    if (nextShow && deviceTypeRef.current === 'phone') {
                      dismissPhoneKeyboardNow();
                    }
                  }}
                  title="Write task with S-Pen / Stylus"
                  style={{
                    padding: isTightQuickAdd ? '9px 10px' : '9px 12px',
                    borderRadius: '10px',
                    border: (showInlinePenStrip || newHandwriting) ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                    backgroundColor: (showInlinePenStrip || newHandwriting) ? 'var(--tag-bg)' : 'var(--surface-elevated)',
                    color: (showInlinePenStrip || newHandwriting) ? 'var(--primary)' : 'var(--text)',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Icon name="pen" size={14} />
                  {!isPhone && !isTightQuickAdd && <span>{newHandwriting ? 'Sketch Ready' : 'Pen'}</span>}
                </button>

                <button
                  type="submit"
                  onPointerDown={markQuickAddActionPress}
                  onMouseDown={(e) => { markQuickAddActionPress(); e.preventDefault(); }}
                  disabled={!newTitle.trim() && !newHandwriting}
                  style={{
                    padding: (isPhone || isTightQuickAdd) ? '10px 15px' : '10px 20px',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'var(--primary-gradient)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: (newTitle.trim() || newHandwriting) ? 'pointer' : 'default',
                    opacity: (newTitle.trim() || newHandwriting) ? 1 : 0.5,
                    whiteSpace: 'nowrap'
                  }}
                >
                  Add
                </button>
                </div>
              </div>
            </form>
          )}
        </main>

        {/* Right Side Task Detail Inspector (Laptop & Tablet) */}
        {!isPhone && selectedTodo && (
          <TaskDetailPanel
            key={selectedTodo.id}
            calendarType={calendarType}
            todo={selectedTodo}
            lists={syncState.lists}
            deviceType={deviceType}
            panelWidth={detailPanelWidth}
            isOverlay={isDetailOverlay}
            todayStr={todayStr}
            syncEngine={syncEngine}
            currentPinContext={currentPinContext}
            isPinnedInCurrentContext={isTodoPinnedInContext(selectedTodo, currentPinContext)}
            onTogglePin={() => handleTogglePinTodo(selectedTodo, currentPinContext)}
            onOpenCanvas={handleOpenCanvas}
            onToggleTodo={handleToggleTodoWithUndo}
            onDeleteTodo={handleDeleteTodoWithUndo}
            onClose={() => setSelectedTodoId(null)}
          />
        )}
      </div>

      {/* Phone Bottom Sheet Task Detail Inspector */}
      {deviceType === 'phone' && selectedTodo && (
        <TaskDetailPanel
          key={selectedTodo.id}
          calendarType={calendarType}
          todo={selectedTodo}
          lists={syncState.lists}
          deviceType={deviceType}
          todayStr={todayStr}
          syncEngine={syncEngine}
          currentPinContext={currentPinContext}
          isPinnedInCurrentContext={isTodoPinnedInContext(selectedTodo, currentPinContext)}
          onTogglePin={() => handleTogglePinTodo(selectedTodo, currentPinContext)}
          onOpenCanvas={handleOpenCanvas}
          onToggleTodo={handleToggleTodoWithUndo}
          onDeleteTodo={handleDeleteTodoWithUndo}
          onClose={() => setSelectedTodoId(null)}
        />
      )}

      {/* ==================================================== */}
      {/* FLOATING ACTION & UNDO TOAST SNACKBAR                */}
      {/* ==================================================== */}
      {undoToast && (() => {
        const isCompleted = undoToast.action === 'completed';
        const isDeleted = undoToast.action === 'deleted';
        const isScheduled = undoToast.action === 'scheduled';
        const primaryLabel = undoToast.actionLabel || (isCompleted ? 'Task completed' : isDeleted ? 'Task deleted' : undoToast.message || 'Action performed');
        const secondaryTitle = undoToast.title || '';
        const hasTomorrowBtn = Boolean(undoToast.onAddTomorrow);
        const isPhoneStacked = hasTomorrowBtn && viewportWidth < 540;

        const isLightTheme = !isDarkTheme;
        const tomorrowColor = isLightTheme ? '#b45309' : '#fbbf24';
        const tomorrowBg = isLightTheme ? 'rgba(245, 158, 11, 0.14)' : 'rgba(251, 191, 36, 0.14)';
        const tomorrowHoverBg = isLightTheme ? 'rgba(245, 158, 11, 0.24)' : 'rgba(251, 191, 36, 0.24)';
        const tomorrowBorder = isLightTheme ? 'rgba(217, 119, 6, 0.42)' : 'rgba(251, 191, 36, 0.38)';
        const undoColor = isLightTheme ? '#0284c7' : '#38bdf8';
        const undoBg = isLightTheme ? 'rgba(2, 132, 199, 0.11)' : 'rgba(56, 189, 248, 0.12)';
        const undoHoverBg = isLightTheme ? 'rgba(2, 132, 199, 0.20)' : 'rgba(56, 189, 248, 0.22)';
        const undoBorder = isLightTheme ? 'rgba(2, 132, 199, 0.36)' : 'rgba(56, 189, 248, 0.35)';

        // Position toast comfortably above bottom inputs / bottom nav
        const bottomPos = deviceType === 'phone'
          ? (activeView === 'analytics' ? (isLandscapePhone ? '60px' : '76px') : (isLandscapePhone ? '114px' : '136px'))
          : (activeView === 'analytics' ? '24px' : '76px');

        const dismissBtn = (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
              setUndoToast(null);
            }}
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '50%',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted, #94a3b8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
              opacity: 0.72,
              transition: 'opacity 0.15s'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
            onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.72'; }}
            title="Dismiss"
          >
            <Icon name="x" size={13} />
          </button>
        );

        const iconBadge = (
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              backgroundColor: isCompleted
                ? 'rgba(16, 185, 129, 0.16)'
                : isDeleted
                ? 'rgba(239, 68, 68, 0.16)'
                : isScheduled
                ? tomorrowBg
                : 'var(--tag-bg, rgba(99, 102, 241, 0.16))',
              color: isCompleted
                ? '#10b981'
                : isDeleted
                ? '#ef4444'
                : isScheduled
                ? tomorrowColor
                : 'var(--primary, #6366f1)'
            }}
          >
            <Icon name={isCompleted ? 'check' : isDeleted ? 'trash' : isScheduled ? 'cal' : 'sparkles'} size={16} />
          </div>
        );

        const textBlock = (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1px' }}>
            <div style={{
              fontSize: '13px',
              fontWeight: 700,
              color: 'var(--text, #f8fafc)',
              lineHeight: 1.3,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}>
              {primaryLabel}
            </div>
            {secondaryTitle && (
              <div
                dir="auto"
                style={{
                  fontSize: '11.5px',
                  fontWeight: 500,
                  color: 'var(--text-muted, #94a3b8)',
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  width: '100%',
                  unicodeBidi: 'plaintext',
                  textAlign: 'start'
                }}
                title={secondaryTitle}
              >
                {secondaryTitle}
              </div>
            )}
          </div>
        );

        const actionButtons = (
          <>
            {undoToast.onAddTomorrow && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAddTomorrowClick}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  flex: isPhoneStacked ? 1 : '0 0 auto',
                  minHeight: isPhoneStacked ? '34px' : undefined,
                  padding: isPhoneStacked ? '6px 10px' : '6px 11px',
                  borderRadius: '999px',
                  border: `1px solid ${tomorrowBorder}`,
                  background: tomorrowBg,
                  color: tomorrowColor,
                  fontWeight: 700,
                  fontSize: '12px',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = tomorrowHoverBg;
                  e.currentTarget.style.borderColor = tomorrowColor;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = tomorrowBg;
                  e.currentTarget.style.borderColor = tomorrowBorder;
                }}
                title="Add a copy of this task for tomorrow"
              >
                <Icon name="cal" size={13} />
                <span>Again Tomorrow</span>
              </button>
            )}

            {undoToast.onUndo && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleUndoClick}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  minHeight: isPhoneStacked ? '34px' : undefined,
                  padding: isPhoneStacked ? '6px 14px' : '6px 11px',
                  borderRadius: '999px',
                  border: `1px solid ${undoBorder}`,
                  background: undoBg,
                  color: undoColor,
                  fontWeight: 700,
                  fontSize: '12px',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = undoHoverBg;
                  e.currentTarget.style.borderColor = undoColor;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = undoBg;
                  e.currentTarget.style.borderColor = undoBorder;
                }}
                title="Undo action"
              >
                <Icon name="undo" size={13} />
                <span>Undo</span>
              </button>
            )}
          </>
        );

        return (
          <div
            key={undoToast.key}
            role="status"
            aria-live="polite"
            style={{
              position: 'fixed',
              left: '50%',
              bottom: bottomPos,
              transform: 'translateX(-50%)',
              zIndex: 350,
              backgroundColor: 'var(--surface-elevated, #1e293b)',
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border-strong, rgba(255, 255, 255, 0.16))',
              borderRadius: '16px',
              padding: isPhoneStacked ? '10px 12px 12px 12px' : '10px 14px 12px 14px',
              boxShadow: '0 16px 36px -4px rgba(0, 0, 0, 0.5), 0 4px 14px rgba(0, 0, 0, 0.25)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              display: 'flex',
              flexDirection: isPhoneStacked ? 'column' : 'row',
              alignItems: isPhoneStacked ? 'stretch' : 'center',
              gap: isPhoneStacked ? '9px' : '12px',
              width: isPhoneStacked ? 'min(420px, calc(100vw - 24px))' : undefined,
              maxWidth: viewportWidth < 540
                ? 'min(420px, calc(100vw - 24px))'
                : (hasTomorrowBtn ? 'min(580px, calc(100vw - 32px))' : 'min(460px, calc(100vw - 32px))'),
              minWidth: '280px',
              animation: 'toastSlideUp 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
              userSelect: 'none',
              overflow: 'hidden'
            }}
          >
            {isPhoneStacked ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  {iconBadge}
                  {textBlock}
                  {dismissBtn}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {actionButtons}
                </div>
              </>
            ) : (
              <>
                {iconBadge}
                {textBlock}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {actionButtons}
                  {dismissBtn}
                </div>
              </>
            )}

            {/* Subtle Countdown Progress Bar */}
            <div style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: '2px',
              backgroundColor: 'rgba(255, 255, 255, 0.08)'
            }}>
              <div style={{
                height: '100%',
                backgroundColor: isCompleted ? '#10b981' : isDeleted ? '#ef4444' : isScheduled ? tomorrowColor : undoColor,
                animation: 'toastCountdown 5s linear forwards'
              }} />
            </div>
          </div>
        );
      })()}

      {/* ==================================================== */}
      {/* MOBILE BOTTOM NAVIGATION                             */}
      {/* ==================================================== */}
      {deviceType === 'phone' && (
        <>
          {showListPickerSheet && (
            <div
              onClick={() => {
                triggerClickLockout();
                setShowListPickerSheet(false);
                handleExitListSelect();
              }}
              style={{
                position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)',
                zIndex: 40, display: 'flex', alignItems: 'flex-end'
              }}
            >
              <div
                onClick={e => e.stopPropagation()}
                onScroll={() => {
                  isTouchScrollingRef.current = true;
                  handleItemTouchCancel();
                }}
                style={{
                  width: '100%', backgroundColor: 'var(--surface)',
                  borderRadius: '20px 20px 0 0',
                  padding: '16px 16px 32px 16px',
                  borderTop: '1px solid var(--border)',
                  maxHeight: '80vh',
                  overflowY: 'auto'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                  {listSelectMode ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          onClick={handleSelectAllLists}
                          style={{
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            color: 'var(--text)',
                            fontSize: '12px',
                            fontWeight: 600,
                            padding: '6px 10px',
                            cursor: 'pointer'
                          }}
                        >
                          {selectedListIds.size === syncState.lists.filter(l => l.id !== 'inbox').length ? 'Deselect All' : 'Select All'}
                        </button>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--primary)' }}>
                          {selectedListIds.size} selected
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          onClick={() => handleRequestDeleteLists(syncState.lists.filter(l => selectedListIds.has(l.id)))}
                          disabled={selectedListIds.size === 0}
                          style={{
                            background: selectedListIds.size > 0 ? '#ef4444' : 'var(--bg-subtle)',
                            border: 'none',
                            borderRadius: '8px',
                            color: selectedListIds.size > 0 ? '#ffffff' : 'var(--text-muted)',
                            fontSize: '12px',
                            fontWeight: 700,
                            padding: '6px 14px',
                            cursor: selectedListIds.size > 0 ? 'pointer' : 'default'
                          }}
                        >
                          Delete ({selectedListIds.size})
                        </button>
                        <button
                          onClick={handleExitListSelect}
                          style={{
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            color: 'var(--text)',
                            fontSize: '12px',
                            fontWeight: 600,
                            padding: '6px 12px',
                            cursor: 'pointer'
                          }}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>My Lists</h3>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          Hold any list to select & delete
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {syncState.lists.some(l => l.id !== 'inbox') && (
                          <button
                            onClick={() => setListSelectMode(true)}
                            style={{
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border)',
                              borderRadius: '8px',
                              color: 'var(--text)',
                              fontSize: '12px',
                              fontWeight: 600,
                              padding: '5px 10px',
                              cursor: 'pointer'
                            }}
                          >
                            Select
                          </button>
                        )}
                        <button
                          onClick={() => { setShowListPickerSheet(false); setShowListsModal(true); }}
                          style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                        >
                          + New List
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div data-lists-container="sheet" style={{ display: 'flex', flexDirection: 'column', gap: '6px', position: 'relative' }}>
                  {syncState.lists.map((list, listIdx) => {
                    const count = syncState.todos.filter(t => !t.completed && !t.deletedAt && t.listId === list.id).length;
                    const isActive = activeView === 'list' && selectedListId === list.id;
                    const isSelected = selectedListIds.has(list.id);
                    const isSystem = list.id === 'inbox';
                    const listOffset = getListDragOffset(listIdx, 'sheet');
                    const isBeingDragged = Boolean(listDrag && listDrag.source === 'sheet' && listDrag.id === list.id);

                    return (
                      <div
                        key={list.id}
                        data-list-item={list.id}
                        onTouchStart={(e) => {
                          lastListTouchTimeRef.current = Date.now();
                          if (e.touches && e.touches[0]) {
                            touchStartCoordRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                            isTouchScrollingRef.current = false;
                          }
                          handleItemTouchStart(list.id, isSystem);
                        }}
                        onTouchMove={(e) => {
                          if (e.touches && e.touches[0] && touchStartCoordRef.current) {
                            const dx = Math.abs(e.touches[0].clientX - touchStartCoordRef.current.x);
                            const dy = Math.abs(e.touches[0].clientY - touchStartCoordRef.current.y);
                            if (dx > 7 || dy > 7) {
                              isTouchScrollingRef.current = true;
                              handleItemTouchCancel();
                            }
                          }
                        }}
                        onTouchEnd={() => {
                          lastListTouchTimeRef.current = Date.now();
                          if (didDragRef.current || listDragRef.current.active) return;
                          handleItemTouchEnd(list.id, isSystem, () => {
                            triggerClickLockout();
                            setActiveView('list');
                            setSelectedListId(list.id);
                            setShowListPickerSheet(false);
                          });
                        }}
                        onMouseDown={(e) => {
                          if (Date.now() - lastListTouchTimeRef.current < 650) return;
                          handleItemTouchStart(list.id, isSystem);
                          if (!listSelectMode && e.button === 0 && !e.target.closest('button')) {
                            const itemEl = e.currentTarget;
                            pendingPointerDragRef.current = {
                              kind: 'list',
                              list,
                              index: listIdx,
                              startX: e.clientX,
                              startY: e.clientY,
                              el: itemEl,
                              gap: 6,
                              source: 'sheet'
                            };
                          }
                        }}
                        onMouseUp={(e) => {
                          if (Date.now() - lastListTouchTimeRef.current < 650) return;
                          if (e.button !== 0) return;
                          pendingPointerDragRef.current = null;
                          if (didDragRef.current || listDragRef.current.active) return;
                          handleItemTouchEnd(list.id, isSystem, () => {
                            triggerClickLockout();
                            setActiveView('list');
                            setSelectedListId(list.id);
                            setShowListPickerSheet(false);
                          });
                        }}
                        onMouseLeave={handleItemTouchCancel}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!isSystem) handleStartListSelect(list.id);
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '12px 14px', borderRadius: '12px',
                          border: isSelected ? '1px solid #ef4444' : isActive ? '1px solid var(--primary)' : '1px solid var(--border)',
                          background: isSelected ? 'rgba(239, 68, 68, 0.08)' : isActive ? 'var(--tag-bg)' : 'var(--bg-subtle)',
                          color: isSelected ? '#ef4444' : isActive ? 'var(--primary)' : 'var(--text)',
                          fontSize: '15px', fontWeight: isActive || isSelected ? 700 : 500,
                          cursor: 'pointer', textAlign: 'left',
                          userSelect: 'none', WebkitUserSelect: 'none',
                          transform: listOffset ? `translateY(${listOffset}px)` : 'none',
                          transition: listDrag ? 'transform 0.22s cubic-bezier(0.2, 0, 0, 1)' : 'none',
                          opacity: isBeingDragged ? 0 : 1,
                          visibility: isBeingDragged ? 'hidden' : 'visible',
                          pointerEvents: isBeingDragged ? 'none' : 'auto'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          {listSelectMode ? (
                            !isSystem ? (
                              <div style={{
                                width: '22px', height: '22px', borderRadius: '50%',
                                border: isSelected ? '2px solid #ef4444' : '2px solid var(--border)',
                                backgroundColor: isSelected ? '#ef4444' : 'transparent',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                color: '#ffffff', fontSize: '13px', fontWeight: 800,
                                flexShrink: 0, pointerEvents: 'none'
                              }}>
                                {isSelected ? '✓' : ''}
                              </div>
                            ) : (
                              <div style={{
                                width: '22px', height: '22px', borderRadius: '50%',
                                border: '1px dashed var(--border)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                color: 'var(--text-muted)', fontSize: '11px',
                                flexShrink: 0, opacity: 0.45, pointerEvents: 'none'
                              }} title="Default system list cannot be deleted">
                                🔒
                              </div>
                            )
                          ) : (
                            <div
                              title="Drag to reorder list"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'var(--text-muted)',
                                opacity: 0.45,
                                cursor: 'grab',
                                touchAction: 'none',
                                padding: '4px 3px',
                                flexShrink: 0
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                handleItemTouchCancel();
                                if (e.button !== 0) return;
                                const itemEl = e.currentTarget.closest('[data-list-item]');
                                if (itemEl) startListDrag(list, listIdx, e.clientY, itemEl, 6, 'sheet');
                              }}
                              onTouchStart={(e) => {
                                e.stopPropagation();
                                handleItemTouchCancel();
                                if (!e.touches || !e.touches[0]) return;
                                const itemEl = e.currentTarget.closest('[data-list-item]');
                                if (itemEl) startListDrag(list, listIdx, e.touches[0].clientY, itemEl, 6, 'sheet');
                              }}
                            >
                              <Icon name="grip" size={14} />
                            </div>
                          )}
                          <span style={{ fontSize: '20px' }}>{normalizeListIcon(list.icon)}</span>
                          <span dir="auto" style={{ unicodeBidi: 'plaintext' }}>{list.name}</span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>{count}</span>
                          {!isSystem && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onMouseUp={(e) => e.stopPropagation()}
                              onTouchStart={(e) => e.stopPropagation()}
                              onTouchEnd={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingList(list);
                              }}
                              title="Edit List"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: '4px',
                                display: 'flex',
                                alignItems: 'center'
                              }}
                            >
                              <Icon name="pen" size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {!isInputFocused && (
          <nav style={{
            height: isLandscapePhone ? '46px' : '60px',
            backgroundColor: 'var(--surface)',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-around',
            flexShrink: 0,
            zIndex: 30
          }}>
            <button
              onClick={() => { setActiveView('today'); setSelectedListId(null); setShowListPickerSheet(false); }}
              style={{
                flex: 1, height: '100%', background: 'none', border: 'none',
                color: activeView === 'today' ? 'var(--primary)' : 'var(--text-muted)',
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', gap: '3px', fontSize: '10px',
                fontWeight: activeView === 'today' ? 700 : 500, cursor: 'pointer'
              }}
            >
              <Icon name="sun" size={19} />
              <span>My Day</span>
            </button>

            <button
              onClick={() => { setShowListPickerSheet(!showListPickerSheet); }}
              style={{
                flex: 1, height: '100%', background: 'none', border: 'none',
                color: (activeView === 'list' || showListPickerSheet) ? 'var(--primary)' : 'var(--text-muted)',
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', gap: '3px', fontSize: '10px',
                fontWeight: (activeView === 'list' || showListPickerSheet) ? 700 : 500, cursor: 'pointer'
              }}
            >
              <Icon name="inbox" size={19} />
              <span>Lists</span>
            </button>

            <button
              onClick={() => { setActiveView('all'); setSelectedListId(null); setShowListPickerSheet(false); }}
              style={{
                flex: 1, height: '100%', background: 'none', border: 'none',
                color: activeView === 'all' ? 'var(--primary)' : 'var(--text-muted)',
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', gap: '3px', fontSize: '10px',
                fontWeight: activeView === 'all' ? 700 : 500, cursor: 'pointer'
              }}
            >
              <Icon name="list" size={19} />
              <span>All</span>
            </button>

            <button
              onClick={() => { setShowPlannerModal(true); setShowListPickerSheet(false); }}
              style={{
                flex: 1, height: '100%', background: 'none', border: 'none',
                color: 'var(--text-muted)',
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', gap: '3px', fontSize: '10px',
                fontWeight: 500, cursor: 'pointer'
              }}
            >
              <Icon name="cal" size={19} />
              <span>Plan Day</span>
            </button>

            <button
              onClick={() => { setActiveView('analytics'); setSelectedListId(null); setShowListPickerSheet(false); }}
              style={{
                flex: 1, height: '100%', background: 'none', border: 'none',
                color: activeView === 'analytics' ? 'var(--primary)' : 'var(--text-muted)',
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', gap: '3px', fontSize: '10px',
                fontWeight: activeView === 'analytics' ? 700 : 500, cursor: 'pointer'
              }}
            >
              <Icon name="chart" size={19} />
              <span>Plots</span>
            </button>
          </nav>
          )}
        </>
      )}

      {/* ==================================================== */}
      {/* MODALS & DRAWERS                                     */}
      {/* ==================================================== */}
      {showCanvasModal && (
        <HandwritingCanvas
          initialImage={canvasInitialImage}
          onSave={handleSaveCanvas}
          onCancel={() => setShowCanvasModal(false)}
        />
      )}

      {showThemeModal && (
        <ThemeSettingsModal
          themeConfig={themeConfig}
          onUpdateThemeConfig={updateThemeConfig}
          currentAppliedTheme={activeAppliedTheme}
          onApplyTheme={applyThemeDirectly}
          onClose={() => setShowThemeModal(false)}
        />
      )}

      {showPlannerModal && (
        <DailyPlannerModal
          deviceType={deviceType}
          calendarType={calendarType}
          dayStartHour={dayStartHour}
          todos={syncState.todos}
          lists={syncState.lists}
          onDismissLeftovers={handleDismissLeftovers}
          onToggleInMyDay={(todoId) => {
            syncEngine.toggleTodoInMyDay(todoId, todayStr);
          }}
          onCarryForward={() => handleCarryForward(null)}
          onClose={() => setShowPlannerModal(false)}
        />
      )}

      {showListsModal && (
        <CustomListsModal
          lists={syncState.lists}
          onAddList={(name, icon, color) => syncEngine.addList(name, icon, color)}
          onUpdateList={(id, patch) => syncEngine.updateList(id, patch)}
          onDeleteList={(id) => syncEngine.deleteList(id)}
          onClose={() => setShowListsModal(false)}
        />
      )}

      {/* Edit Single List Modal (Header Edit List button, Right-Click Context Menu, Mobile Sheet) */}
      {editingList && (
        <EditListModal
          isOpen={Boolean(editingList)}
          list={syncState.lists.find(l => l.id === editingList.id) || editingList}
          onClose={() => setEditingList(null)}
          onSave={(patch) => {
            syncEngine.updateList(editingList.id, patch);
            setEditingList(null);
          }}
          onDelete={(listId) => {
            const target = syncState.lists.find(l => l.id === listId);
            setEditingList(null);
            if (target) handleRequestDeleteLists([target]);
          }}
        />
      )}

      {/* Sidebar List Right-Click Context Menu (Laptop / Desktop) */}
      {listContextMenu && (() => {
        const targetList = syncState.lists.find(l => l.id === listContextMenu.list.id) || listContextMenu.list;
        const isSystemList = targetList.id === 'inbox';
        const menuWidth = 196;
        const menuHeight = isSystemList ? 96 : 184;
        const left = Math.max(8, Math.min(listContextMenu.x, window.innerWidth - menuWidth - 10));
        const top = Math.max(8, Math.min(listContextMenu.y, window.innerHeight - menuHeight - 10));

        return (
          <div
            data-list-context-backdrop="true"
            onClick={() => setListContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setListContextMenu(null);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1040,
              backgroundColor: 'transparent'
            }}
          >
            <div
              data-list-context-menu="true"
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              style={{
                position: 'fixed',
                top: `${top}px`,
                left: `${left}px`,
                width: `${menuWidth}px`,
                backgroundColor: 'var(--surface-elevated, #1e293b)',
                border: '1px solid var(--border, #334155)',
                borderRadius: '12px',
                boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
                padding: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                color: 'var(--text)',
                zIndex: 1041
              }}
            >
              <div style={{
                padding: '6px 10px 7px 10px',
                borderBottom: '1px solid var(--border)',
                marginBottom: '2px',
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                fontSize: '12px',
                fontWeight: 700,
                color: 'var(--text-muted)'
              }}>
                <span style={{ fontSize: '14px' }}>{normalizeListIcon(targetList.icon)}</span>
                <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', unicodeBidi: 'plaintext' }}>
                  {targetList.name}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingList(targetList);
                  setListContextMenu(null);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-subtle)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
              >
                <Icon name="pen" size={14} style={{ color: 'var(--primary)' }} />
                <span>Edit List</span>
              </button>

              {!isSystemList && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleStartListSelect(targetList.id);
                      setListContextMenu(null);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text)',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-subtle)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    <Icon name="list" size={14} style={{ color: 'var(--text-muted)' }} />
                    <span>Select Lists</span>
                  </button>

                  <div style={{ height: '1px', backgroundColor: 'var(--border)', margin: '2px 4px' }} />

                  <button
                    type="button"
                    onClick={() => {
                      setListContextMenu(null);
                      handleRequestDeleteLists([targetList]);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: '#ef4444',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.12)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    <Icon name="trash" size={14} />
                    <span>Delete List</span>
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Friendly Devices & Pairing Modal */}
      {showDevicesModal && (
        <DevicesPairingModal
          syncEngine={syncEngine}
          p2pInfo={syncState.p2pInfo}
          deviceType={deviceType}
          onClose={() => setShowDevicesModal(false)}
        />
      )}

      {/* Settings & Preferences Modal (Calendars, Themes, Backups) */}
      {showSettingsModal && (
        <SettingsModal
          calendarType={calendarType}
          onSelectCalendarType={handleSelectCalendarType}
          showWeekdayInTasks={showWeekdayInTasks}
          onToggleShowWeekdayInTasks={handleToggleShowWeekdayInTasks}
          dayStartHour={dayStartHour}
          onSelectDayStartHour={handleSelectDayStartHour}
          onOpenThemeModal={() => setShowThemeModal(true)}
          onOpenDeviceModal={() => setShowDevicesModal(true)}
          onImportSuccess={(result) => {
            const count = result?.summary?.taskCount || result?.importedTodos?.length || 0;
            triggerUndoToast({
              action: 'imported',
              actionLabel: `Imported ${count} task${count === 1 ? '' : 's'}`,
              title: Object.keys(result?.summary?.targetListCounts || {}).join(', ') || 'SyncToDo'
            }, () => {
              syncEngine.revertImportedBatch(result?.undoSnapshot);
            });
          }}
          syncEngine={syncEngine}
          syncState={syncState}
          deviceType={deviceType}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* Quick Add Multi-Calendar Picker Modal (Laptop / Tablet) */}
      {showQuickAddCalendar && (
        <CalendarPickerModal
          isOpen={showQuickAddCalendar}
          value={newDueDate || todayStr}
          todayStr={todayStr}
          calendarType={calendarType}
          deviceType={deviceType}
          onSelect={(iso) => {
            setNewDueDate(iso || '');
            setShowQuickAddCalendar(false);
          }}
          onClose={() => setShowQuickAddCalendar(false)}
        />
      )}

      {/* List Deletion Confirmation Modal */}
      {listsToDelete && listsToDelete.length > 0 && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.7)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 300,
          padding: '16px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '420px',
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '20px',
            padding: '24px',
            boxShadow: 'var(--card-shadow)',
            color: 'var(--text)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <span style={{
                width: '38px', height: '38px', borderRadius: '12px',
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#ef4444',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                <Icon name="trash" size={18} />
              </span>
              <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--text)' }}>
                {listsToDelete.length === 1 ? 'Delete List' : `Delete ${listsToDelete.length} Lists`}
              </h3>
            </div>

            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 14px 0' }}>
              Are you sure you want to delete {listsToDelete.length === 1 ? (
                <strong style={{ color: 'var(--text)' }}>"{listsToDelete[0].name}"</strong>
              ) : (
                <strong style={{ color: 'var(--text)' }}>{listsToDelete.length} selected lists</strong>
              )}?
            </p>

            <div style={{
              padding: '10px 14px',
              borderRadius: '10px',
              backgroundColor: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              marginBottom: '20px',
              fontSize: '12px',
              color: 'var(--text-muted)',
              lineHeight: 1.45
            }}>
              <span style={{ fontWeight: 700, color: '#38bdf8' }}>Safe Deletion + Undo: </span>
              Tasks in {listsToDelete.length === 1 ? 'this list' : 'these lists'} will move to <b>Inbox</b>, and you can Undo immediately after.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setListsToDelete(null)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  background: 'transparent',
                  color: 'var(--text)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteLists}
                style={{
                  padding: '9px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#ef4444',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {listsToDelete.length === 1 ? 'Delete List' : `Delete ${listsToDelete.length} Lists`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Card for Task Reordering (Exact visual replica of the lifted card) */}
      {taskDrag && (() => {
        const todo = taskDrag.todo;
        const listObj = syncState.lists.find(l => l.id === todo.listId);
        const steps = Array.isArray(todo.steps) ? todo.steps : [];
        const doneSteps = steps.filter(s => s.completed).length;
        const isInlineNote = todo.isInlineHandwriting === true || (todo.isInlineHandwriting !== false && todo.handwriting && (!todo.title || todo.title === 'Handwritten task' || todo.title === 'Handwritten sketch' || todo.title.trim() === ''));

        return (
          <div
            ref={taskDragFloatingRef}
            style={{
              position: 'fixed',
              top: `${taskDrag.currentY - taskDrag.offsetY}px`,
              left: `${taskDrag.rect.left}px`,
              width: `${taskDrag.rect.width}px`,
              minHeight: `${taskDrag.rect.height}px`,
              pointerEvents: 'none',
              zIndex: 999999,
              transform: 'scale(1.02)',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.5), 0 0 0 2px var(--primary)',
              borderRadius: '12px',
              backgroundColor: 'var(--surface-elevated)',
              willChange: 'top, transform'
            }}
          >
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              padding: deviceType === 'phone' ? '12px' : '12px 14px',
              borderRadius: '12px',
              gap: deviceType === 'phone' ? '10px' : '12px'
            }}>
              <div style={{ color: 'var(--primary)', display: 'flex', alignItems: 'center', marginTop: '2px', padding: '4px 3px' }}>
                <Icon name="grip" size={14} />
              </div>
              <div style={{
                width: '22px', height: '22px', minWidth: '22px',
                borderRadius: '50%',
                border: todo.priority === 'high' ? '2px solid #ef4444' : '2px solid var(--text-muted)',
                marginTop: '2px'
              }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: deviceType === 'phone' ? '14.5px' : '15px',
                  fontWeight: 600, lineHeight: 1.4, color: 'var(--text)',
                  wordBreak: 'break-word'
                }}>
                  {isInlineNote ? (
                    <HandwrittenTitle src={todo.handwriting} isCompleted={false} isDarkTheme={isDarkTheme} />
                  ) : (
                    <BidiTaskTitle title={todo.title} />
                  )}
                </div>

                {todo.notes && (
                  <div
                    dir={hasPersianChar(todo.notes) ? 'rtl' : 'ltr'}
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-muted)',
                      marginTop: '3px',
                      lineHeight: 1.35,
                      display: '-webkit-box',
                      WebkitLineClamp: 1,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      unicodeBidi: 'plaintext',
                      textAlign: detectBidiDirection(todo.title) === 'rtl' ? 'right' : 'left'
                    }}
                  >
                    {todo.notes}
                  </div>
                )}

                {todo.handwriting && !isInlineNote && (
                  <div style={{
                    marginTop: '6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '3px 8px',
                    borderRadius: '8px',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)'
                  }}>
                    <span style={{ fontSize: '11px', color: 'var(--primary)', fontWeight: 700 }}>
                      Attachment
                    </span>
                  </div>
                )}

                {/* Badges in Floating Card */}
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: '6px',
                  justifyContent: detectBidiDirection(todo.title) === 'rtl' ? 'flex-end' : 'flex-start'
                }}>
                  {listObj && (activeView !== 'list' || selectedListId !== listObj.id) && (
                    <span style={{
                      fontSize: '10.5px',
                      padding: '2px 7px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      <span>{normalizeListIcon(listObj.icon)}</span> {listObj.name}
                    </span>
                  )}

                  {steps.length > 0 && (
                    <span style={{
                      fontSize: '10.5px',
                      padding: '2px 7px',
                      borderRadius: '6px',
                      backgroundColor: doneSteps === steps.length ? 'rgba(16, 185, 129, 0.14)' : 'var(--tag-bg)',
                      color: doneSteps === steps.length ? '#10b981' : 'var(--primary)',
                      fontWeight: 700
                    }}>
                      ✓ {doneSteps}/{steps.length}
                    </span>
                  )}

                  {todo.priority === 'high' && (
                    <span style={{
                      fontSize: '10.5px', padding: '2px 7px', borderRadius: '6px',
                      background: 'rgba(239, 68, 68, 0.14)', color: '#ef4444', fontWeight: 700,
                      display: 'inline-flex', alignItems: 'center', gap: '3px'
                    }}>
                      <Icon name="flag" size={10} /> High
                    </span>
                  )}

                  {todo.dueDate && (
                    <span
                      dir={calendarType === 'gregorian' ? 'ltr' : 'rtl'}
                      style={{
                        fontSize: '10.5px', padding: '2px 7px', borderRadius: '6px',
                        background: (!todo.completed && todo.dueDate < todayStr) ? 'rgba(239, 68, 68, 0.14)' : 'var(--bg-subtle)',
                        color: (!todo.completed && todo.dueDate < todayStr) ? '#ef4444' : 'var(--text-muted)',
                        fontWeight: (!todo.completed && todo.dueDate < todayStr) ? 700 : 600,
                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                        unicodeBidi: 'isolate'
                      }}
                    >
                      <Icon name="cal" size={11} />
                      <span style={{ unicodeBidi: 'isolate' }}>
                        {formatDueDateBadge(todo.dueDate, todayStr, calendarType, showWeekdayInTasks)}
                      </span>
                      {todo.reminderTime ? ` · ${todo.reminderTime}` : ''}
                    </span>
                  )}

                  {todo.recurrence && todo.recurrence !== 'none' && (
                    <span style={{
                      fontSize: '10.5px', padding: '2px 7px', borderRadius: '6px',
                      background: 'rgba(99, 102, 241, 0.14)', color: 'var(--primary)', fontWeight: 600,
                      display: 'inline-flex', alignItems: 'center', gap: '3px'
                    }}>
                      <Icon name="repeat" size={10} />
                      {todo.recurrence === 'custom' ? `Every ${todo.recurrenceInterval}d` : todo.recurrence}
                    </span>
                  )}
                </div>
              </div>

              {/* Quick Action Badges */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', opacity: 0.65 }}>
                {isTodoInMyDay(todo, todayStr) && (
                  <div style={{ color: '#fbbf24', padding: '5px', display: 'flex' }}>
                    <Icon name="sun" size={15} />
                  </div>
                )}
                <div style={{ color: 'var(--text-muted)', padding: '5px', display: 'flex' }}>
                  <Icon name="trash" size={15} />
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Row for List Reordering (Sidebar & Mobile Bottom Sheet) */}
      {listDrag && (
        <div
          style={{
            position: 'fixed',
            top: `${listDrag.currentY - listDrag.offsetY}px`,
            left: `${listDrag.rect.left}px`,
            width: `${listDrag.rect.width}px`,
            height: `${listDrag.rect.height}px`,
            pointerEvents: 'none',
            zIndex: 999999,
            transform: 'scale(1.03)',
            boxShadow: '0 18px 36px rgba(0, 0, 0, 0.45), 0 0 0 1.5px var(--primary)',
            borderRadius: listDrag.source === 'sheet' ? '12px' : '8px',
            backgroundColor: 'var(--surface-elevated)',
            color: 'var(--text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: listDrag.source === 'sheet' ? '12px 14px' : '7px 10px',
            fontSize: listDrag.source === 'sheet' ? '15px' : '13px',
            fontWeight: 700,
            willChange: 'top, transform'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: listDrag.source === 'sheet' ? '10px' : '8px' }}>
            <div style={{ color: 'var(--primary)', display: 'flex', alignItems: 'center', padding: '2px' }}>
              <Icon name="grip" size={listDrag.source === 'sheet' ? 14 : 12} />
            </div>
            <span style={{ fontSize: listDrag.source === 'sheet' ? '20px' : '15px' }}>{normalizeListIcon(listDrag.list.icon)}</span>
            <span dir="auto" style={{ unicodeBidi: 'plaintext' }}>{listDrag.list.name}</span>
          </div>
          <span style={{ fontSize: listDrag.source === 'sheet' ? '13px' : '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
            {syncState.todos.filter(t => !t.completed && !t.deletedAt && t.listId === listDrag.list.id).length}
          </span>
        </div>
      )}

      {/* Invisible Click-Blocker Layer during sheet closure lockout */}
      {isIgnoringClicks && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999999,
            background: 'transparent',
            pointerEvents: 'auto'
          }}
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); }}
          onTouchStart={(e) => { e.stopPropagation(); e.preventDefault(); }}
        />
      )}
    </div>
  );
}
