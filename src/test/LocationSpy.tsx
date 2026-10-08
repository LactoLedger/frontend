import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { spy } from "./locationState";

export default function LocationSpy() {
  const location = useLocation();
  useEffect(() => {
    spy.location = location.pathname + location.search + location.hash;
  });
  return null;
}
