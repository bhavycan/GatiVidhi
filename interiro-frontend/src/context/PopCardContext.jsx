import { createContext, useContext, useRef, useState } from "react";

const PopcardContext = createContext();

// The "popcard" is the small banner pinned to the top-left of most screens.
//
//   showPopcard(message)                 → persistent label (e.g. "Share" while a sheet is open)
//   showPopcard("", false)               → hide it
//   showPopcard(message, flag, duration) → timed toast, always shown for `duration` ms.
//     Callers pass flag=true for success and flag=false for errors; both are shown.
export const PopcardProvider = ({ children }) => {
  const [popcard, setPopcard] = useState({ message: "", visible: false, id: null });
  const timeoutRef = useRef(null);

  const showPopcard = (msg, visible = true, duration = null) => {
    const newId = Date.now();
    const shouldShow = duration ? Boolean(msg) : visible;
    setPopcard({ message: msg, visible: shouldShow, id: newId });

    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    if (shouldShow && duration) {
      timeoutRef.current = setTimeout(() => {
        setPopcard((prev) => (prev.id === newId ? { ...prev, visible: false } : prev));
      }, duration);
    }
  };

  return (
    <PopcardContext.Provider value={{ popcard, showPopcard }}>
      {children}
    </PopcardContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const usePopcard = () => useContext(PopcardContext);
