import React, { useEffect, useRef, useState } from 'react';
import { useToast } from './Toast';

const GSI_SCRIPT_ID = 'google-identity-services-script';
const GSI_SRC = 'https://accounts.google.com/gsi/client';

const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#FFC107"
      d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
    />
    <path
      fill="#FF3D00"
      d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
    />
    <path
      fill="#4CAF50"
      d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
    />
    <path
      fill="#1976D2"
      d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
    />
  </svg>
);

const GoogleSignInButton = ({ onCredential, disabled = false }) => {
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const buttonContainerRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const [sdkReady, setSdkReady] = useState(Boolean(window.google?.accounts?.id));
  const [sdkError, setSdkError] = useState(false);
  const toast = useToast();

  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId) return;

    if (window.google?.accounts?.id) {
      setSdkReady(true);
      return;
    }

    const handleLoad = () => {
      if (window.google?.accounts?.id) {
        setSdkReady(true);
        setSdkError(false);
      }
    };

    const handleError = () => {
      setSdkError(true);
    };

    let script = document.getElementById(GSI_SCRIPT_ID);
    if (!script) {
      script = document.createElement('script');
      script.id = GSI_SCRIPT_ID;
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);
    return () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };
  }, [clientId]);

  useEffect(() => {
    if (!clientId || !sdkReady || !window.google?.accounts?.id || !buttonContainerRef.current) {
      return;
    }

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response?.credential && callbackRef.current) {
          callbackRef.current(response.credential);
        } else {
          toast.error('Google did not return a valid sign-in credential.');
        }
      },
    });

    buttonContainerRef.current.innerHTML = '';
    const width = Math.min(360, buttonContainerRef.current.parentElement?.offsetWidth || 320);
    window.google.accounts.id.renderButton(buttonContainerRef.current, {
      theme: 'outline',
      size: 'large',
      shape: 'rectangular',
      text: 'continue_with',
      width,
    });
  }, [clientId, sdkReady, toast]);

  const showFallback = !clientId || !sdkReady;

  return (
    <div style={{ width: '100%' }}>
      {showFallback && (
        <button
          type="button"
          className="btn-secondary"
          disabled={disabled}
          onClick={() => {
            if (!clientId) {
              toast.error('Google Sign-In is not configured (missing VITE_GOOGLE_CLIENT_ID).');
            } else if (sdkError) {
              toast.error('Unable to load Google Sign-In. Please check your network or ad blocker.');
            } else {
              toast.info('Google Sign-In is still initializing. Please try again in a moment.');
            }
          }}
          style={{
            width: '100%',
            justifyContent: 'center',
            padding: '10px 14px',
            gap: '10px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #CBD5E1',
            color: '#1E293B',
            fontWeight: 600,
          }}
        >
          <GoogleLogo />
          <span>Continue with Google</span>
        </button>
      )}

      <div
        ref={buttonContainerRef}
        style={{
          width: '100%',
          display: showFallback ? 'none' : 'flex',
          justifyContent: 'center',
          opacity: disabled ? 0.6 : 1,
          pointerEvents: disabled ? 'none' : 'auto',
        }}
      />
    </div>
  );
};

export default GoogleSignInButton;
