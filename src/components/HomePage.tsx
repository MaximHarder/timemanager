import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getWorkDays} from '../constants/workDays';
import {calculateEndTime} from '../utils/timeUtils';
import {useTimeTracking} from '../hooks/useTimeTracking';
import {openTimePopup} from '../utils/popupUtils';
import {useOverride} from '../hooks/useOverride';
import {WorkTimeData, WorkPlan} from '../utils/autoStopUtils';
import {getPlans} from '../constants/plans';
import {
    buildNotificationMilestones,
    getNotificationPermission,
    requestNotificationPermission,
    NotificationPermissionState,
} from '../utils/notificationMilestones';
import { milestonesFingerprint, syncDayPushSchedule } from '../utils/pushClient';

// Components
import Settings from './Settings';
import TimeDisplay from './TimeDisplay';
import PlanSelector from './PlanSelector';
import Controls from './Controls';
import BreakManager from './BreakManager';
import Warnings from './Warnings';
import AutoStopManager from './AutoStopManager';
import OverrideToggle from './OverrideToggle';

const HomePage: React.FC = () => {
    // Get current day's minimum work minutes from user settings
    const today = new Date();
    const dayOfWeek = today.getDay();
    const workDays = getWorkDays();
    const minWorkMinutes = workDays[dayOfWeek];

    // Use the time tracking hook
    const [state, actions] = useTimeTracking();

    // Calculate total break time
    const totalBreakTime = useMemo(() => {
        return state.breaks.reduce((sum, b) => {
            if (b.start && b.end) {
                return sum + (b.end.getTime() - b.start.getTime()) / 1000 / 60;
            } else if (b.duration) {
                return sum + b.duration;
            }
            return sum;
        }, 0);
    }, [state.breaks]);

    // Prepare work time data for AutoStopManager
    const workTimeData: WorkTimeData = useMemo(() => ({
        startTime: state.startTime || new Date(),
        endTime: state.status === 'stopped' ? new Date() : null,
        breaks: state.breaks.filter(b => b.start && b.end).map(b => ({
            start: b.start!,
            end: b.end!
        })),
        totalWorkTime: state.workedMinutes,
        totalBreakTime: totalBreakTime,
        isOnBreak: state.status === 'paused'
    }), [state.startTime, state.status, state.breaks, state.workedMinutes, totalBreakTime]);

    // Get current plan for AutoStopManager
    const plans = getPlans();
    const currentPlan = plans[state.plan];
    // Map Plan interface to WorkPlan interface
    // maxPresenceTime = max + 1 hour buffer, maxWorkTime = max
    const workPlan: WorkPlan | null = currentPlan ? {
        name: currentPlan.name,
        maxPresenceTime: currentPlan.max + 60, // Add 1 hour buffer for presence time
        maxWorkTime: currentPlan.max
    } : null;

    // Use override hook
    const {
        isOverrideActive
    } = useOverride({
        workTime: { isOnBreak: state.status === 'paused' },
        onOverrideChange: undefined
    });

    const [notificationPermission, setNotificationPermission] =
        useState<NotificationPermissionState>(() => getNotificationPermission());
    const lastScheduleFingerprintRef = useRef<string>('');

    const milestones = useMemo(
        () =>
            buildNotificationMilestones({
                startTime: state.startTime,
                breaks: state.breaks,
                plannedWork: state.plannedWork,
                workedMinutes: state.workedMinutes,
                status: state.status,
                plannedEndTime: state.plannedEndTime,
                plannedOvertimeMinutes: state.plannedOvertimeMinutes,
                planMaxMinutes: currentPlan?.max ?? 0,
                overrideActive: isOverrideActive,
            }),
        [
            state.startTime,
            state.breaks,
            state.plannedWork,
            state.workedMinutes,
            state.status,
            state.plannedEndTime,
            state.plannedOvertimeMinutes,
            currentPlan?.max,
            isOverrideActive,
        ]
    );

    useEffect(() => {
        setNotificationPermission(getNotificationPermission());
    }, []);

    useEffect(() => {
        if (notificationPermission !== 'granted') return;
        const fingerprint = milestonesFingerprint(milestones);
        if (fingerprint === lastScheduleFingerprintRef.current) return;
        lastScheduleFingerprintRef.current = fingerprint;
        void syncDayPushSchedule(notificationPermission, milestones);
    }, [notificationPermission, milestones]);

    const handleRequestNotifications = useCallback(async () => {
        const result = await requestNotificationPermission();
        setNotificationPermission(result);
        if (result === 'granted') {
            const fingerprint = milestonesFingerprint(milestones);
            lastScheduleFingerprintRef.current = fingerprint;
            void syncDayPushSchedule(result, milestones);
        }
    }, [milestones]);

    // Handle work time stop from AutoStopManager
    const handleWorkTimeStop = useCallback(() => {
        if (state.status === 'running' || state.status === 'paused') {
            actions.stop();
        }
    }, [state.status, actions]);

    // Calculate end time
    const endTime = useCallback(() => {
        return calculateEndTime(
            state.startTime,
            state.breaks,
            state.plannedWork,
            state.workedMinutes,
            state.status
        );
    }, [state.startTime, state.breaks, state.plannedWork, state.workedMinutes, state.status]);

    // Handle opening the popup
    const handleOpenPopup = useCallback(() => {
        openTimePopup();
    }, []);

    const notificationStatusText =
        notificationPermission === 'granted'
            ? 'Erinnerungen erlaubt'
            : notificationPermission === 'denied'
              ? 'Erinnerungen blockiert — im Browser freigeben'
              : notificationPermission === 'unsupported'
                ? 'Erinnerungen werden von diesem Browser nicht unterstützt'
                : 'Erinnerungen noch nicht freigegeben';

    return (
        <>
            {/* SEO Content Section - Hidden but accessible to search engines */}
            <div className="sr-only">
                <h2>Zeiterfassung Online - Professioneller Timetracker</h2>
                <p>
                    Kostenlose Arbeitszeiterfassung online für Unternehmen und Selbstständige. 
                    Erfassen Sie Ihre Arbeitszeit, Pausenzeiten und Überstunden einfach und präzise. 
                    Unser Zeiterfassungstool ist konform mit dem deutschen Arbeitszeitgesetz (ArbZG) 
                    und erfordert keine Anmeldung oder Registrierung.
                </p>
                <h3>Funktionen der Arbeitszeiterfassung</h3>
                <ul>
                    <li>Arbeitszeit erfassen und berechnen</li>
                    <li>Pausenzeiten verwalten und dokumentieren</li>
                    <li>Überstunden automatisch berechnen</li>
                    <li>Stundenzettel digital erstellen</li>
                    <li>Arbeitszeit nachweis für Steuerberater</li>
                    <li>Zeiterfassung ohne Anmeldung</li>
                    <li>Responsive Design für alle Geräte</li>
                    <li>Arbeitszeit exportieren und drucken</li>
                </ul>
                <h3>Zeiterfassung Software für verschiedene Branchen</h3>
                <p>
                    Ideal für Büroangestellte, Handwerker, Freelancer, Selbstständige, 
                    Berater und alle Berufsgruppen, die ihre Arbeitszeit dokumentieren müssen. 
                    Unser Timetracker unterstützt flexible Arbeitszeiten und verschiedene Arbeitsmodelle.
                </p>
            </div>

            <Settings
                manualStart={state.manualStart}
                plannedWork={state.plannedWork}
                minWorkMinutes={minWorkMinutes}
                onManualStartChange={actions.setManualStart}
                onPlannedWorkChange={actions.setPlannedWork}
            />

            <div className="mb-6 p-4 bg-white/10 rounded-xl text-white shadow-sm ring-1 ring-white/10">
                <h2 className="text-xl font-semibold text-white mb-3">Tagesplan</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="text-white block mb-1" htmlFor="planned-end-time">
                            Geplantes Arbeitsende
                        </label>
                        <input
                            id="planned-end-time"
                            type="time"
                            value={state.plannedEndTime || ''}
                            onChange={(e) => actions.setPlannedEndTime(e.target.value || null)}
                            className="w-full rounded-lg bg-white/10 text-white border border-white/20 px-3 py-2 outline-none focus:border-white/40 focus:ring-0"
                            title="Geplantes Arbeitsende (HH:MM), leer = Voraussicht"
                        />
                    </div>
                    <div>
                        <label className="text-white block mb-1" htmlFor="planned-overtime">
                            Geplante Überstunden (Minuten)
                        </label>
                        <input
                            id="planned-overtime"
                            type="number"
                            min={0}
                            step={1}
                            value={state.plannedOvertimeMinutes}
                            onChange={(e) => actions.setPlannedOvertimeMinutes(Number(e.target.value))}
                            className="w-full rounded-lg bg-white/10 text-white border border-white/20 px-3 py-2 outline-none focus:border-white/40 focus:ring-0"
                            title="Geplante Überstunden als Dauer in Minuten"
                        />
                    </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-white/80">
                    <span>{notificationStatusText}</span>
                    {notificationPermission === 'default' && (
                        <button
                            type="button"
                            onClick={handleRequestNotifications}
                            className="rounded-lg bg-white/20 px-3 py-1.5 text-white hover:bg-white/30"
                        >
                            Erinnerungen erlauben
                        </button>
                    )}
                    {notificationPermission === 'granted' && milestones.length > 0 && (
                        <span className="text-white/60">
                            {milestones.length} Erinnerung{milestones.length !== 1 ? 'en' : ''} geplant
                        </span>
                    )}
                </div>
            </div>

            <div className="mb-4">
                <TimeDisplay
                    workedMinutes={state.workedMinutes}
                    plannedWork={state.plannedWork}
                    endTime={endTime()}
                    breaks={state.breaks}
                    startTime={state.startTime}
                    plannedEndTime={state.plannedEndTime}
                />
                <div className="flex justify-center mt-2">
                    <button
                        onClick={handleOpenPopup}
                        className="middle none rounded-lg bg-white/20 py-2.5 px-5 text-center align-middle text-sm font-semibold text-white shadow-sm shadow-black/10 backdrop-blur-sm transition-all hover:bg-white/30 hover:shadow-md"
                        data-ripple-light="true"
                    >
                        Zeiten in Popup öffnen
                    </button>
                </div>
            </div>

            <PlanSelector
                selectedPlan={state.plan}
                onPlanChange={actions.setPlan}
            />

            <Controls
                status={state.status}
                breaks={state.breaks}
                startTime={state.startTime}
                onStart={actions.start}
                onPause={actions.pause}
                onResume={actions.resume}
                onStop={actions.stop}
            />

            <BreakManager
                breaks={state.breaks}
                onAddBreak={actions.addBreak}
                onDeleteBreak={actions.deleteBreak}
                onResetToDefaultBreaks={actions.resetToDefaultBreaks}
                onUpdateBreakStart={actions.updateBreakStart}
                onUpdateBreakEnd={actions.updateBreakEnd}
                onUpdateBreakDuration={actions.updateBreakDuration}
            />

            {/* Override Toggle - Show only when work is active */}
            {state.status === 'running' && workPlan && (
                <OverrideToggle
                    workTime={{ isOnBreak: false }}
                    className="mb-4"
                />
            )}

            {/* Auto Stop Manager - Show only when work is active and plan exists */}
            {state.status === 'running' && workPlan && state.startTime && (
                <AutoStopManager
                    workTime={workTimeData}
                    plan={workPlan}
                    overrideActive={isOverrideActive}
                    onWorkTimeStop={handleWorkTimeStop}
                    className="mb-4"
                />
            )}

            <Warnings warnings={state.warnings}/>

            <div className="mt-8 pt-6 border-t border-white/20">
                <div className="flex justify-center">
                    <button
                        onClick={actions.clearAllData}
                        className="middle inline-flex items-center gap-2 rounded-lg bg-red-600 py-3 px-6 text-center align-middle text-sm font-semibold text-white shadow-sm shadow-red-900/20 transition-all hover:bg-red-700 hover:shadow-md"
                        data-ripple-light="true"
                    >
                        <span className="w-5 h-5">🗑️</span>
                        Alle Daten löschen
                    </button>
                </div>
                <p className="text-center text-white/70 text-sm mt-2">
                    Löscht alle gespeicherten Daten (LocalStorage & Cookies) und setzt die Anwendung zurück
                </p>

                <div className="mt-4 p-4 bg-blue-500/20 rounded-lg border border-blue-400/30">
                    <div className="flex items-start gap-3">
                        <span className="text-blue-300 text-lg">ℹ️</span>
                        <div className="text-blue-100 text-sm">
                            <p className="font-medium mb-1">Cookie-Information</p>
                            <p className="text-blue-200">
                                Diese Webseite verwendet Cookies und LocalStorage, um Ihre Arbeitszeiterfassungsdaten
                                lokal zu speichern. Die Daten werden nur auf Ihrem Gerät gespeichert und nicht an
                                externe Server übertragen. Sie können diese Daten jederzeit über den obigen Button
                                vollständig löschen.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};

export default HomePage;
