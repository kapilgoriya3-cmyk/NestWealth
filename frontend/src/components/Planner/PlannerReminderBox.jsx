import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { notificationsAPI } from '../../services/api';
import {
  ensurePushForReminderOptIn,
  getExistingPushSubscription,
  getNotificationPermission,
  getPushCapabilities,
} from '../../utils/pushNotifications';
import { getBrowserTimeZone } from './plannerHelpers';

const PlannerReminderBox = ({
  enabled,
  label,
  date,
  time,
  showDate = false,
  onToggle,
  onDateChange,
  onTimeChange,
}) => {
  const [pushHint, setPushHint] = useState({ tone: 'neutral', text: '' });
  const [checkingPush, setCheckingPush] = useState(false);

  useEffect(() => {
    let active = true;
    if (!enabled) {
      setPushHint({ tone: 'neutral', text: '' });
      return () => {
        active = false;
      };
    }

    const inspectPassiveStatus = async () => {
      const caps = getPushCapabilities();
      if (!caps.supported) {
        if (active) {
          setPushHint({
            tone: 'info',
            text: 'In-app reminder active. Phone push is not supported in this browser.',
          });
        }
        return;
      }

      const permission = getNotificationPermission();
      if (permission === 'denied') {
        if (active) {
          setPushHint({
            tone: 'warning',
            text: 'In-app reminder active. Phone notifications are blocked in browser settings.',
          });
        }
        return;
      }

      if (permission === 'granted') {
        const sub = await getExistingPushSubscription();
        if (active) {
          setPushHint(
            sub
              ? { tone: 'success', text: 'In-app & phone push notifications enabled for this device.' }
              : { tone: 'info', text: 'In-app reminder active. Phone push will sync on save.' }
          );
        }
      }
    };

    inspectPassiveStatus();
    return () => {
      active = false;
    };
  }, [enabled]);

  const handleCheckboxChange = async (e) => {
    const checked = e.target.checked;
    onToggle(checked);
    if (!checked) return;

    setCheckingPush(true);
    try {
      const result = await ensurePushForReminderOptIn(notificationsAPI);
      if (result.pushEnabled) {
        setPushHint({
          tone: 'success',
          text: 'In-app & phone push notifications enabled for this device.',
        });
      } else if (result.status === 'denied') {
        setPushHint({
          tone: 'warning',
          text: 'In-app reminder active. Phone notifications are blocked in browser settings.',
        });
      } else if (result.status === 'unsupported' || result.status === 'sw_unavailable') {
        setPushHint({
          tone: 'info',
          text: `In-app reminder active. ${result.message || 'Phone push unavailable here.'}`,
        });
      } else if (result.message) {
        setPushHint({
          tone: 'warning',
          text: `In-app reminder active. ${result.message}`,
        });
      }
    } finally {
      setCheckingPush(false);
    }
  };

  const hintColor =
    pushHint.tone === 'success'
      ? '#047857'
      : pushHint.tone === 'warning'
        ? '#B45309'
        : '#64748B';

  return (
    <div className="planner-reminder-box">
      <label className="planner-reminder-toggle">
        <input type="checkbox" checked={enabled} onChange={handleCheckboxChange} />
        <Bell size={14} color="#10B981" />
        <span>{label}</span>
      </label>

      {enabled && (
        <>
          <div className="responsive-grid-2" style={{ marginTop: '10px', alignItems: 'end' }}>
            {showDate && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Reminder Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={date}
                  onChange={(e) => onDateChange?.(e.target.value)}
                  required
                />
              </div>
            )}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>{showDate ? `Reminder Time (${getBrowserTimeZone()})` : `Reminder Time (${date})`}</label>
              <input
                type="time"
                className="form-input"
                value={time}
                onChange={(e) => onTimeChange?.(e.target.value)}
                required
              />
            </div>
            {!showDate && (
              <div style={{ fontSize: '11px', color: '#64748B', paddingBottom: '6px' }}>
                Timezone: <strong>{getBrowserTimeZone()}</strong>
              </div>
            )}
          </div>

          {(checkingPush || pushHint.text) && (
            <div style={{ fontSize: '11.5px', color: hintColor, marginTop: '8px', fontWeight: 500 }}>
              {checkingPush ? 'Checking phone notification status...' : pushHint.text}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default PlannerReminderBox;

