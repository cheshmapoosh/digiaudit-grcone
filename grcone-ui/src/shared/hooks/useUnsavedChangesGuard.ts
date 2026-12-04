import { useCallback, useEffect, useRef } from "react";
import { useBeforeUnload, useBlocker, useLocation, type BlockerFunction } from "react-router-dom";

export function useUnsavedChangesGuard(dirty: boolean, preservesDrafts?: BlockerFunction) {
    const bypassRef = useRef(false);
    const location = useLocation();
    const blocker = useBlocker((navigation) => {
        const { currentLocation, nextLocation } = navigation;
        const locationChanges = `${currentLocation.pathname}${currentLocation.search}`
            !== `${nextLocation.pathname}${nextLocation.search}`;
        if (!dirty || !locationChanges) return false;
        if (bypassRef.current) {
            bypassRef.current = false;
            return false;
        }
        return !preservesDrafts?.(navigation);
    });

    useEffect(() => {
        bypassRef.current = false;
    }, [location.key]);

    useBeforeUnload(useCallback((event) => {
        if (!dirty) return;
        event.preventDefault();
        event.returnValue = "";
    }, [dirty]));

    const runWithNavigationBypass = useCallback((action: () => void) => {
        bypassRef.current = true;
        try {
            action();
        } catch (error) {
            bypassRef.current = false;
            throw error;
        }
        queueMicrotask(() => {
            bypassRef.current = false;
        });
    }, []);

    return { blocker, runWithNavigationBypass };
}
