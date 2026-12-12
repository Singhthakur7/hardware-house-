import { useCallback, useEffect, useRef, useState } from 'react';
import { ProfileSubScreen, RouteState, TabId } from '../types/store';

declare global {
  interface Window {
    handleAndroidBack?: () => boolean;
  }
}

const DEFAULT_ROUTE: RouteState = {
  tab: 'home',
  categoryId: 'all',
  subCategory: 'All',
  productId: null,
  profileSubScreen: null,
  adminOpen: false,
  modal: null,
};

function encodeRouteToHash(route: RouteState): string {
  const parts: string[] = [];
  if (route.adminOpen) {
    parts.push('/admin');
  } else if (route.productId) {
    parts.push(`/product/${encodeURIComponent(route.productId)}`);
  } else if (route.tab === 'profile' && route.profileSubScreen) {
    parts.push(`/profile/${route.profileSubScreen}`);
  } else if (route.tab === 'categories') {
    parts.push(`/categories/${encodeURIComponent(route.categoryId)}`);
  } else {
    parts.push(`/${route.tab}`);
  }

  if (route.modal) {
    parts.push(`?modal=${route.modal}`);
  }
  return `#${parts.join('')}`;
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseHashToRoute(hash: string): RouteState {
  const clean = (hash || '#/home').replace(/^#/, '');
  const [pathPart, queryPart] = clean.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart || '');
  const modal = (params.get('modal') as RouteState['modal']) || null;

  if (segments[0] === 'admin') {
    return { ...DEFAULT_ROUTE, tab: 'profile', adminOpen: true, modal };
  }
  if (segments[0] === 'product' && segments[1]) {
    return {
      ...DEFAULT_ROUTE,
      productId: safeDecodeURIComponent(segments[1]),
      modal,
    };
  }
  if (segments[0] === 'categories') {
    return {
      ...DEFAULT_ROUTE,
      tab: 'categories',
      categoryId: segments[1] ? safeDecodeURIComponent(segments[1]) : 'all',
      modal,
    };
  }
  if (segments[0] === 'profile') {
    const sub = (segments[1] as ProfileSubScreen) || null;
    return {
      ...DEFAULT_ROUTE,
      tab: 'profile',
      profileSubScreen: sub,
      modal,
    };
  }
  const validTabs: TabId[] = ['home', 'categories', 'cart', 'wallet', 'profile'];
  const tab = validTabs.includes(segments[0] as TabId)
    ? (segments[0] as TabId)
    : 'home';
  return { ...DEFAULT_ROUTE, tab, modal };
}

function isSameRoute(a: RouteState, b: RouteState): boolean {
  return (
    a.tab === b.tab &&
    a.categoryId === b.categoryId &&
    a.subCategory === b.subCategory &&
    a.productId === b.productId &&
    a.profileSubScreen === b.profileSubScreen &&
    a.adminOpen === b.adminOpen &&
    a.modal === b.modal
  );
}

export function useAppNavigation(enabled = true) {
  const [route, setRoute] = useState<RouteState>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const h = window.location.hash.toLowerCase();
      if (
        !h.startsWith('#/super-admin') &&
        !h.startsWith('#/vendor-admin') &&
        h !== '#/admin' &&
        h !== '#/vendor'
      ) {
        return parseHashToRoute(window.location.hash);
      }
    }
    return DEFAULT_ROUTE;
  });

  // Maintain an explicit internal navigation stack so Android hardware Back
  // works reliably in both WebView (via handleAndroidBack) and browser popstate
  const stackRef = useRef<RouteState[]>([route]);
  const routeRef = useRef<RouteState>(route);
  const ignorePopRef = useRef(false);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  // Ensure initial hash & history state exist ONLY on storefront routes
  useEffect(() => {
    if (!enabled) return;
    try {
      const p = window.location.pathname.toLowerCase();
      if (
        p.startsWith('/super-admin') ||
        p.startsWith('/vendor-admin') ||
        p === '/admin' ||
        p === '/vendor'
      ) {
        return;
      }
      const initialHash = encodeRouteToHash(routeRef.current);
      window.history.replaceState({ route: routeRef.current }, '', initialHash);
    } catch {
      // Safe guard for restricted WebViews
    }
  }, [enabled]);

  const pushRoute = useCallback((next: RouteState) => {
    const current = routeRef.current;
    if (isSameRoute(current, next)) return;

    stackRef.current = [...stackRef.current, next];
    routeRef.current = next;
    setRoute(next);

    try {
      const hash = encodeRouteToHash(next);
      window.history.pushState({ route: next }, '', hash);
    } catch {
      try {
        window.location.hash = encodeRouteToHash(next);
      } catch {
        // ignore
      }
    }
  }, []);

  const replaceRoute = useCallback((next: RouteState) => {
    const stack = stackRef.current;
    stackRef.current = [...stack.slice(0, Math.max(0, stack.length - 1)), next];
    routeRef.current = next;
    setRoute(next);

    try {
      const hash = encodeRouteToHash(next);
      window.history.replaceState({ route: next }, '', hash);
    } catch {
      // ignore
    }
  }, []);

  const goBack = useCallback((): boolean => {
    const current = routeRef.current;

    // 1. Always close an open modal/sheet first
    if (current.modal) {
      const closed: RouteState = { ...current, modal: null };
      if (stackRef.current.length > 1) {
        stackRef.current = stackRef.current.slice(0, -1);
      } else {
        stackRef.current = [closed];
      }
      routeRef.current = closed;
      setRoute(closed);
      try {
        ignorePopRef.current = true;
        window.history.replaceState({ route: closed }, '', encodeRouteToHash(closed));
        setTimeout(() => {
          ignorePopRef.current = false;
        }, 50);
      } catch {
        // ignore
      }
      return true;
    }

    // 2. Pop from internal history stack if available
    if (stackRef.current.length > 1) {
      const newStack = stackRef.current.slice(0, -1);
      const prev = newStack[newStack.length - 1];
      stackRef.current = newStack;
      routeRef.current = prev;
      setRoute(prev);
      try {
        ignorePopRef.current = true;
        window.history.replaceState({ route: prev }, '', encodeRouteToHash(prev));
        setTimeout(() => {
          ignorePopRef.current = false;
        }, 50);
      } catch {
        // ignore
      }
      return true;
    }

    // 3. Fallback hierarchy: close Admin -> Product -> ProfileSubScreen -> non-Home tab -> Home
    if (current.adminOpen) {
      const fallback: RouteState = { ...DEFAULT_ROUTE, tab: 'profile' };
      stackRef.current = [fallback];
      routeRef.current = fallback;
      setRoute(fallback);
      try {
        window.history.replaceState({ route: fallback }, '', encodeRouteToHash(fallback));
      } catch {
        // ignore
      }
      return true;
    }

    if (current.productId) {
      const fallback: RouteState = { ...current, productId: null };
      stackRef.current = [fallback];
      routeRef.current = fallback;
      setRoute(fallback);
      try {
        window.history.replaceState({ route: fallback }, '', encodeRouteToHash(fallback));
      } catch {
        // ignore
      }
      return true;
    }

    if (current.profileSubScreen) {
      const fallback: RouteState = { ...DEFAULT_ROUTE, tab: 'profile' };
      stackRef.current = [fallback];
      routeRef.current = fallback;
      setRoute(fallback);
      try {
        window.history.replaceState({ route: fallback }, '', encodeRouteToHash(fallback));
      } catch {
        // ignore
      }
      return true;
    }

    if (current.tab !== 'home') {
      stackRef.current = [DEFAULT_ROUTE];
      routeRef.current = DEFAULT_ROUTE;
      setRoute(DEFAULT_ROUTE);
      try {
        window.history.replaceState(
          { route: DEFAULT_ROUTE },
          '',
          encodeRouteToHash(DEFAULT_ROUTE)
        );
      } catch {
        // ignore
      }
      return true;
    }

    // Already at Home root with no modals open — allow Android WebView to handle exit
    return false;
  }, []);

  // Listen to browser / Android WebView popstate events
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (ignorePopRef.current) return;

      const stateRoute = event.state?.route as RouteState | undefined;
      if (stateRoute) {
        if (stackRef.current.length > 1) {
          stackRef.current = stackRef.current.slice(0, -1);
        } else {
          stackRef.current = [stateRoute];
        }
        routeRef.current = stateRoute;
        setRoute(stateRoute);
        return;
      }

      // If browser popped past our stack, run goBack logic
      const parsed = parseHashToRoute(window.location.hash);
      routeRef.current = parsed;
      setRoute(parsed);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Expose global window.handleAndroidBack() for Android WebView bridge
  useEffect(() => {
    window.handleAndroidBack = () => goBack();
    return () => {
      delete window.handleAndroidBack;
    };
  }, [goBack]);

  // Convenience navigation methods
  const navigateTab = useCallback(
    (tab: TabId, categoryId?: string) => {
      pushRoute({
        ...DEFAULT_ROUTE,
        tab,
        categoryId: categoryId ?? (tab === 'categories' ? routeRef.current.categoryId : 'all'),
        subCategory: 'All',
      });
    },
    [pushRoute]
  );

  const openCategory = useCallback(
    (categoryId: string, subCategory = 'All') => {
      pushRoute({
        ...DEFAULT_ROUTE,
        tab: 'categories',
        categoryId,
        subCategory,
      });
    },
    [pushRoute]
  );

  const selectCategoryInPlace = useCallback(
    (categoryId: string, subCategory = 'All') => {
      replaceRoute({
        ...routeRef.current,
        tab: 'categories',
        categoryId,
        subCategory,
      });
    },
    [replaceRoute]
  );

  const openProduct = useCallback(
    (productId: string) => {
      pushRoute({
        ...routeRef.current,
        productId,
        modal: null,
      });
    },
    [pushRoute]
  );

  const openProfileSubScreen = useCallback(
    (sub: ProfileSubScreen) => {
      pushRoute({
        ...DEFAULT_ROUTE,
        tab: 'profile',
        profileSubScreen: sub,
      });
    },
    [pushRoute]
  );

  const openModal = useCallback(
    (modal: NonNullable<RouteState['modal']>) => {
      pushRoute({
        ...routeRef.current,
        modal,
      });
    },
    [pushRoute]
  );

  const replaceModal = useCallback(
    (modal: RouteState['modal']) => {
      replaceRoute({
        ...routeRef.current,
        modal,
      });
    },
    [replaceRoute]
  );

  const closeModal = useCallback(() => {
    if (routeRef.current.modal) {
      goBack();
    }
  }, [goBack]);

  const openAdmin = useCallback(() => {
    pushRoute({
      ...DEFAULT_ROUTE,
      tab: 'profile',
      adminOpen: true,
      modal: null,
    });
  }, [pushRoute]);

  const closeAdmin = useCallback(() => {
    replaceRoute({
      ...DEFAULT_ROUTE,
      tab: 'profile',
      adminOpen: false,
      modal: null,
    });
  }, [replaceRoute]);

  return {
    route,
    goBack,
    navigateTab,
    openCategory,
    selectCategoryInPlace,
    openProduct,
    openProfileSubScreen,
    openModal,
    replaceModal,
    closeModal,
    openAdmin,
    closeAdmin,
  };
}
