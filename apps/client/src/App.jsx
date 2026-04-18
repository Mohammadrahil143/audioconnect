import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const USERS = ['alice', 'bob'];
const RTC_CONFIG = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

export default function App() {
  const defaultUser = new URLSearchParams(window.location.search).get('user');
  const [currentUser, setCurrentUser] = useState(USERS.includes(defaultUser) ? defaultUser : 'alice');
  const [presence, setPresence] = useState({ alice: false, bob: false });
  const [status, setStatus] = useState('Ready');
  const [ringingFrom, setRingingFrom] = useState('');
  const [inCallWith, setInCallWith] = useState('');

  const socketRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const incomingOfferRef = useRef(null);

  const otherUser = useMemo(() => (currentUser === 'alice' ? 'bob' : 'alice'), [currentUser]);

  const cleanupPeer = () => {
    if (peerRef.current) {
      peerRef.current.onicecandidate = null;
      peerRef.current.ontrack = null;
      peerRef.current.close();
      peerRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    setInCallWith('');
  };

  const ensureLocalStream = async () => {
    if (localStreamRef.current) return localStreamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    localStreamRef.current = stream;
    return stream;
  };

  const createPeerConnection = async (targetUser) => {
    const stream = await ensureLocalStream();
    const pc = new RTCPeerConnection(RTC_CONFIG);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current?.emit('ice-candidate', {
          to: targetUser,
          candidate: event.candidate
        });
      }
    };

    pc.ontrack = (event) => {
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
      }
    };

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    peerRef.current = pc;
    return pc;
  };

  useEffect(() => {
    const socket = io({
      path: '/socket.io',
      query: { userId: currentUser }
    });

    socketRef.current = socket;
    setStatus(`Connected as ${currentUser}`);

    socket.on('users-presence', (nextPresence) => setPresence(nextPresence));

    socket.on('incoming-call', ({ from, offer }) => {
      incomingOfferRef.current = offer;
      setRingingFrom(from);
      setStatus(`Incoming call from ${from}`);
    });

    socket.on('call-answered', async ({ from, answer }) => {
      try {
        await peerRef.current?.setRemoteDescription(new RTCSessionDescription(answer));
        setInCallWith(from);
        setStatus(`In call with ${from}`);
      } catch (error) {
        setStatus(`Answer apply failed: ${error.message}`);
      }
    });

    socket.on('ice-candidate', async ({ candidate }) => {
      try {
        if (peerRef.current && candidate) {
          await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch (error) {
        setStatus(`ICE error: ${error.message}`);
      }
    });

    socket.on('call-ended', ({ from }) => {
      cleanupPeer();
      setRingingFrom('');
      setStatus(`Call ended by ${from}`);
    });

    socket.on('user-unavailable', ({ to }) => {
      cleanupPeer();
      setStatus(`${to} is offline`);
    });

    socket.on('error-message', (message) => {
      setStatus(message);
    });

    return () => {
      socket.disconnect();
      cleanupPeer();
      setRingingFrom('');
    };
  }, [currentUser]);

  const startCall = async () => {
    try {
      setStatus(`Calling ${otherUser}...`);
      const pc = await createPeerConnection(otherUser);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current?.emit('call-user', { to: otherUser, offer });
      setInCallWith(otherUser);
    } catch (error) {
      setStatus(`Call failed: ${error.message}`);
      cleanupPeer();
    }
  };

  const acceptCall = async () => {
    if (!incomingOfferRef.current || !ringingFrom) return;

    try {
      const caller = ringingFrom;
      const pc = await createPeerConnection(caller);
      await pc.setRemoteDescription(new RTCSessionDescription(incomingOfferRef.current));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socketRef.current?.emit('answer-call', {
        to: caller,
        answer
      });

      incomingOfferRef.current = null;
      setRingingFrom('');
      setInCallWith(caller);
      setStatus(`In call with ${caller}`);
    } catch (error) {
      setStatus(`Accept failed: ${error.message}`);
      cleanupPeer();
    }
  };

  const rejectCall = () => {
    incomingOfferRef.current = null;
    setStatus(`Rejected call from ${ringingFrom}`);
    setRingingFrom('');
  };

  const endCall = () => {
    if (inCallWith) {
      socketRef.current?.emit('end-call', { to: inCallWith });
    }
    cleanupPeer();
    setStatus('Call ended');
  };

  return (
    <main className="app">
      <section className="card">
        <h1>AudioConnect</h1>
        <p className="hint">Open this app in 2 tabs: one as alice and one as bob.</p>

        <label htmlFor="user">Current user</label>
        <select
          id="user"
          value={currentUser}
          onChange={(event) => setCurrentUser(event.target.value)}
          disabled={Boolean(inCallWith)}
        >
          {USERS.map((user) => (
            <option key={user} value={user}>
              {user}
            </option>
          ))}
        </select>

        <div className="presence">
          <span>alice: {presence.alice ? 'online' : 'offline'}</span>
          <span>bob: {presence.bob ? 'online' : 'offline'}</span>
        </div>

        <p className="status">{status}</p>

        {!ringingFrom && !inCallWith && (
          <button onClick={startCall} disabled={!presence[otherUser]}>
            Call {otherUser}
          </button>
        )}

        {ringingFrom && (
          <div className="actions">
            <button onClick={acceptCall}>Accept</button>
            <button onClick={rejectCall} className="secondary">
              Reject
            </button>
          </div>
        )}

        {inCallWith && (
          <button onClick={endCall} className="danger">
            End Call
          </button>
        )}

        <audio ref={remoteAudioRef} autoPlay />
      </section>
    </main>
  );
}
