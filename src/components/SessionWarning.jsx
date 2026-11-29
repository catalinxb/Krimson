import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { AlertCircle, Clock } from "lucide-react";

export function SessionWarning() {
    const { sessionWarning, extendSession, logout } = useAuth();
    // The moment the session will be logged out; the countdown is derived from it
    const deadline = useMemo(
        // eslint-disable-next-line react-hooks/purity -- deliberately captured once per warning
        () => (sessionWarning ? Date.now() + sessionWarning.timeRemaining : null),
        [sessionWarning]
    );
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!deadline) return;
        const interval = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(interval);
    }, [deadline]);

    if (!sessionWarning) {
        return null;
    }

    const countdown = Math.max(0, Math.ceil((deadline - now) / 1000));

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="panel p-6 max-w-md w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
                <div className="flex items-start gap-4">
                    <div className="p-2 bg-primary-soft rounded-lg shrink-0">
                        <AlertCircle className="w-6 h-6 text-primary" />
                    </div>
                    <div className="flex-1">
                        <h3 className="text-lg font-semibold mb-2">
                            Session Expiring Soon
                        </h3>
                        <p className="text-muted-foreground text-sm mb-4">
                            Your session will expire due to inactivity. Click "Stay Logged In" to continue.
                        </p>

                        <div className="flex items-center gap-2 text-primary mb-4">
                            <Clock className="w-4 h-4" />
                            <span className="font-mono text-lg font-semibold">
                                {formatTime(countdown)}
                            </span>
                        </div>

                        <div className="flex gap-3">
                            <button
                                onClick={extendSession}
                                className="btn btn-primary flex-1"
                            >
                                Stay Logged In
                            </button>
                            <button
                                onClick={() => logout()}
                                className="btn btn-secondary flex-1"
                            >
                                Logout Now
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
