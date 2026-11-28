import React, { useEffect, useRef, useState } from 'react';
import {
  Bus,
  Car,
  Hash,
  Lock,
  Megaphone,
  MessageSquarePlus,
  Send,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { sendDeviceNotification } from '../lib/notifications';

interface ChannelItem {
  id: number;
  slug: string;
  name: string;
  kind: 'global' | 'house' | 'dm';
  houseId: number | null;
}

interface ChatMessage {
  id: number;
  channelId: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: string;
}

interface DirectoryMember {
  id: number;
  displayName: string;
  role: string;
  houseName: string;
}

interface NoticeItem {
  id: number;
  title: string;
  body: string;
  scope: string;
  category: string;
  pinned: boolean;
  authorName: string;
  createdAt: string;
}

interface RideItem {
  id: number;
  rideKind: 'offer' | 'request';
  visibility: 'house_only' | 'all_houses';
  driverName: string;
  originArea: string;
  destination: string;
  departAt: string;
  seatsTotal: number;
  seatsRemaining: number;
  notes: string;
  joinedByMe: boolean;
  riders: Array<{ userId: number; displayName: string }>;
}

export const CommunityView: React.FC = () => {
  const { user, houses, setActiveView, showToast } = useApp();
  const isStaff = user?.role === 'admin' || user?.role === 'manager';

  const [tab, setTab] = useState<'chat' | 'notices' | 'rides'>('chat');
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [directory, setDirectory] = useState<DirectoryMember[]>([]);
  const [showDirectory, setShowDirectory] = useState(false);

  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeScope, setNoticeScope] = useState<'house' | 'global'>('house');
  const [noticeHouseId, setNoticeHouseId] = useState<number>(user?.houseId || houses[0]?.id || 1);

  const [rides, setRides] = useState<RideItem[]>([]);
  const [rideKind, setRideKind] = useState<'offer' | 'request'>('offer');
  const [rideVisibility, setRideVisibility] = useState<'all_houses' | 'house_only'>('all_houses');
  const [originArea, setOriginArea] = useState('');
  const [destination, setDestination] = useState('');
  const [departAt, setDepartAt] = useState('');
  const [seatsTotal, setSeatsTotal] = useState(3);
  const [rideNotes, setRideNotes] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadChannels = async () => {
    const [chRes, dirRes] = await Promise.all([
      apiFetch<{ channels: ChannelItem[] }>('/api/channels'),
      apiFetch<{ members: DirectoryMember[] }>('/api/directory'),
    ]);
    setChannels(chRes.channels || []);
    setDirectory((dirRes.members || []).filter((m) => m.id !== user?.id));
    if (!activeChannelId && chRes.channels?.length) {
      setActiveChannelId(chRes.channels[0].id);
    }
  };

  const loadMessages = async (channelId: number) => {
    const res = await apiFetch<{ messages: ChatMessage[] }>(`/api/channels/${channelId}/messages`);
    setMessages(res.messages || []);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const loadNotices = async () => {
    const res = await apiFetch<{ notices: NoticeItem[] }>('/api/notices');
    setNotices(res.notices || []);
  };

  const loadRides = async () => {
    const res = await apiFetch<{ rides: RideItem[] }>('/api/rides');
    setRides(res.rides || []);
  };

  useEffect(() => {
    void Promise.all([loadChannels(), loadNotices(), loadRides()]).catch((err) => {
      showToast(err?.message || 'Unable to load community data.', 'error');
    });
  }, []);

  useEffect(() => {
    if (activeChannelId) {
      void loadMessages(activeChannelId).catch(() => {});
    }
  }, [activeChannelId]);

  // Live WebSocket subscription for community chat
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${proto}//${window.location.host}/ws/community`);
      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (data.type === 'chat_message' && data.message) {
            if (data.channelId === activeChannelId) {
              setMessages((prev) =>
                prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
              );
            }
            if (data.message.senderId !== user?.id && document.hidden) {
              void sendDeviceNotification(
                `Dry Ground Message · ${data.message.senderName}`,
                String(data.message.body || '').slice(0, 140),
                `chat-${data.message.id}`
              );
            }
          }
        } catch {
          // ignore malformed frames
        }
      };
    } catch {
      // fallback seamlessly to REST refresh
    }
    return () => {
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [activeChannelId]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || !draft.trim()) return;
    const body = draft.trim();
    setDraft('');
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/channels/${activeChannelId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ body }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
    } catch (err: any) {
      showToast(err?.message || 'Unable to send message.', 'error');
    }
  };

  const startDm = async (recipientId: number) => {
    try {
      const res = await apiFetch<{ channel: ChannelItem }>('/api/channels/dm', {
        method: 'POST',
        body: JSON.stringify({ recipientId }),
      });
      await loadChannels();
      setActiveChannelId(res.channel.id);
      setShowDirectory(false);
    } catch (err: any) {
      showToast(err?.message || 'Unable to start direct message.', 'error');
    }
  };

  const postNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: noticeTitle,
          body: noticeBody,
          scope: user?.role === 'admin' ? noticeScope : 'house',
          houseId: noticeScope === 'house' ? noticeHouseId : null,
          category: 'announcement',
        }),
      });
      setNoticeTitle('');
      setNoticeBody('');
      showToast('Bulletin notice published.', 'success');
      await loadNotices();
    } catch (err: any) {
      showToast(err?.message || 'Unable to post notice.', 'error');
    }
  };

  const postRide = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/rides', {
        method: 'POST',
        body: JSON.stringify({
          rideKind,
          visibility: rideVisibility,
          originArea,
          destination,
          departAt,
          seatsTotal,
          notes: rideNotes,
        }),
      });
      setOriginArea('');
      setDestination('');
      setDepartAt('');
      setRideNotes('');
      showToast('Peer ride posted.', 'success');
      await loadRides();
    } catch (err: any) {
      showToast(err?.message || 'Unable to post ride.', 'error');
    }
  };

  const toggleJoinRide = async (rideId: number) => {
    try {
      const res = await apiFetch<{ joined: boolean }>(`/api/rides/${rideId}/join`, {
        method: 'POST',
      });
      showToast(res.joined ? 'Seat reserved on peer carpool.' : 'Left peer carpool.', 'info');
      await loadRides();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update seat.', 'error');
    }
  };

  const activeChannel = channels.find((c) => c.id === activeChannelId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Brotherhood & House Communication</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Community, Notices & Rides.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Stay connected across your house channel, all-house fellowship, private 1:1 DMs, and
            peer carpools to meetings or work.
          </p>
        </div>

        <div className="flex gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl self-start">
          {(
            [
              ['chat', 'Live Chat'],
              ['notices', 'Bulletin Board'],
              ['rides', 'Peer Rides'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                tab === id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Channels + Member Directory */}
          <div className="lg:col-span-4 space-y-4">
            <div className="surface-card p-3 space-y-1">
              <div className="px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Channels & DMs
                </span>
                <button
                  type="button"
                  onClick={() => setShowDirectory((v) => !v)}
                  className="text-xs font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 hover:underline"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>New DM</span>
                </button>
              </div>
              {channels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChannelId(ch.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-sm flex items-center gap-2.5 transition ${
                    ch.id === activeChannelId
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
                      : 'hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {ch.kind === 'dm' ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Hash className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{ch.name}</span>
                </button>
              ))}
            </div>

            {showDirectory && (
              <div className="surface-card p-4 space-y-2.5">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Opt-In Member Directory
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Shows display name and house only—no clean dates, phone numbers, or emails.
                </p>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {directory.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => startDm(m.id)}
                      className="w-full text-left rounded-lg px-3 py-2 bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold">{m.displayName}</span>
                      <span className="text-[var(--text-muted)]">{m.houseName}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Active Conversation */}
          <div className="lg:col-span-8 surface-card flex flex-col h-[520px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm">{activeChannel?.name || 'Select a channel'}</div>
                <div className="text-xs text-[var(--text-muted)]">
                  {activeChannel?.kind === 'dm'
                    ? 'Private 1:1 direct message · Visible only to participants'
                    : activeChannel?.kind === 'house'
                    ? 'House-scoped channel · Isolated to your assigned residence'
                    : 'All Dry Ground residences · Creekside, Whitaker & Benzing'}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {messages.length === 0 ? (
                <div className="text-center text-xs text-[var(--text-muted)] py-12">
                  No messages yet. Say hello to start the thread.
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="text-[11px] text-[var(--text-muted)] mb-1 px-1">
                        {m.senderName} ·{' '}
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </div>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          mine
                            ? 'bg-[var(--accent-primary)] text-white rounded-br-sm'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-bl-sm'
                        }`}
                      >
                        {m.body}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={sendMessage}
              className="p-3.5 border-t border-[var(--border-subtle)] flex gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a respectful message..."
                className="input-field"
              />
              <button type="submit" className="btn-primary px-4 py-2.5 flex items-center gap-1.5">
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline text-xs">Send</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'notices' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {isStaff && (
            <form onSubmit={postNotice} className="lg:col-span-5 surface-card p-6 space-y-4">
              <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-[var(--accent-warm)]" />
                Post Bulletin Notice
              </h2>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Headline</label>
                <input
                  type="text"
                  required
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="Sunday House Meeting & Deep Clean Reminder"
                  className="input-field"
                />
              </div>
              {user?.role === 'admin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1 min-w-0">
                    <label className="text-xs font-semibold">Audience</label>
                    <select
                      value={noticeScope}
                      onChange={(e) => setNoticeScope(e.target.value as 'house' | 'global')}
                      className="input-field"
                    >
                      <option value="global">All 3 Houses</option>
                      <option value="house">Specific House</option>
                    </select>
                  </div>
                  {noticeScope === 'house' && (
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">House</label>
                      <select
                        value={noticeHouseId}
                        onChange={(e) => setNoticeHouseId(Number(e.target.value))}
                        className="input-field"
                      >
                        {houses.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs font-semibold">Details</label>
                <textarea
                  rows={4}
                  required
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  placeholder="Share schedule updates, reminders, or house news..."
                  className="input-field resize-y"
                />
              </div>
              <button type="submit" className="btn-primary w-full py-2.5 text-sm">
                Publish Notice
              </button>
            </form>
          )}

          <div className={`${isStaff ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {notices.map((n) => (
              <article key={n.id} className="surface-card p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-base">{n.title}</h3>
                  <span className="text-xs text-[var(--text-muted)]">
                    {n.scope === 'global' ? 'All Houses' : 'House Notice'} ·{' '}
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{n.body}</p>
                <div className="text-xs text-[var(--text-muted)]">Posted by {n.authorName}</div>
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === 'rides' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={postRide} className="lg:col-span-5 surface-card p-6 space-y-4">
            <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
              <Car className="w-5 h-5 text-[var(--accent-primary)]" />
              Post Peer Ride or Request
            </h2>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Peer rides are voluntary resident-to-resident carpools and are not guaranteed housing
              transportation.
            </p>
            <div className="rounded-xl bg-[var(--tint-sage)] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Bus className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Need a ride to the bus stop? Use your free House Wi-Fi + WeGo Link Uber voucher.</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('resources')}
                className="font-semibold text-[var(--accent-primary)] hover:underline shrink-0"
              >
                Open Free Uber →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold">Type</label>
                <select
                  value={rideKind}
                  onChange={(e) => setRideKind(e.target.value as 'offer' | 'request')}
                  className="input-field"
                >
                  <option value="offer">Offering a Ride</option>
                  <option value="request">Requesting a Ride</option>
                </select>
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold">Visibility</label>
                <select
                  value={rideVisibility}
                  onChange={(e) => setRideVisibility(e.target.value as 'all_houses' | 'house_only')}
                  className="input-field"
                >
                  <option value="all_houses">All Dry Ground Houses</option>
                  <option value="house_only">My House Only</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Pickup Area</label>
              <input
                type="text"
                required
                value={originArea}
                onChange={(e) => setOriginArea(e.target.value)}
                placeholder="e.g., Creekside Driveway"
                className="input-field"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Destination</label>
              <input
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g., Last Stop Club — 7:00 PM Unity Group"
                className="input-field"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold">Departure Time</label>
                <input
                  type="text"
                  required
                  value={departAt}
                  onChange={(e) => setDepartAt(e.target.value)}
                  placeholder="Tonight · 6:30 PM"
                  className="input-field"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold">Open Seats</label>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={seatsTotal}
                  onChange={(e) => setSeatsTotal(Number(e.target.value))}
                  className="input-field font-mono-num"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Notes (optional)</label>
              <input
                type="text"
                value={rideNotes}
                onChange={(e) => setRideNotes(e.target.value)}
                placeholder="Returning right after the meeting"
                className="input-field"
              />
            </div>
            <button type="submit" className="btn-primary w-full py-2.5 text-sm">
              Post Ride
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {rides.map((r) => (
              <div key={r.id} className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-warm)]">
                      {r.rideKind === 'offer' ? 'Ride Offer' : 'Ride Request'} ·{' '}
                      {r.visibility === 'all_houses' ? 'All Houses' : 'My House Only'}
                    </div>
                    <h3 className="font-semibold text-base mt-0.5">
                      {r.originArea} → {r.destination}
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {r.departAt} · Posted by {r.driverName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleJoinRide(r.id)}
                    className={
                      r.joinedByMe
                        ? 'btn-secondary px-3.5 py-2 text-xs'
                        : 'btn-primary px-3.5 py-2 text-xs'
                    }
                  >
                    {r.joinedByMe ? 'Leave Seat' : `Join (${r.seatsRemaining} left)`}
                  </button>
                </div>
                {r.notes && <p className="text-xs text-[var(--text-muted)]">{r.notes}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
