import { useEffect, useState } from 'react';
import type { ShowServices } from './services';

export function useBeatNow(services: ShowServices, counting: boolean): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!counting) return undefined;
    const timer = setInterval(() => {
      setTick((tick) => tick + 1);
    }, 100);
    return () => {
      clearInterval(timer);
    };
  }, [services, counting]);
  return services.clock.position(performance.now());
}
