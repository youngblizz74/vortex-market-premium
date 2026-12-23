import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { ChatMessage } from '../types/marketplace';

function getMessageTimeMs(msg: ChatMessage): number {
  const ts = msg.createdAt as { toMillis?: () => number } | Date | number | undefined;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export async function sendChatMessage(params: {
  senderUid: string;
  senderName: string;
  senderRole: 'buyer' | 'seller' | 'admin';
  recipientUid: string;
  recipientName?: string;
  conversationId?: string;
  text: string;
  appId?: string;
  appTitle?: string;
  encrypted?: boolean;
}): Promise<ChatMessage> {
  const cleanText = params.text.trim().slice(0, 2000);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }

  const messageId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const conversationId =
    params.conversationId ||
    (params.recipientUid === 'all'
      ? 'broadcast'
      : [params.senderUid, params.recipientUid].sort().join('_'));

  const payload: ChatMessage = {
    id: messageId,
    conversationId,
    senderUid: params.senderUid,
    senderName: params.senderName.trim().slice(0, 80) || 'User',
    senderRole: params.senderRole,
    recipientUid: params.recipientUid,
    recipientName: (params.recipientName || '').trim().slice(0, 80),
    text: cleanText,
    encrypted: params.encrypted ?? true,
    read: false,
    createdAt: serverTimestamp(),
    ...(params.appId ? { appId: params.appId } : {}),
    ...(params.appTitle ? { appTitle: params.appTitle.slice(0, 100) } : {}),
  };

  try {
    await setDoc(doc(db, 'chatMessages', messageId), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chatMessages/${messageId}`);
    throw err;
  }
}

export function subscribeToUserMessages(
  uid: string,
  isAdmin: boolean,
  onUpdate: (messages: ChatMessage[]) => void
): () => void {
  if (isAdmin) {
    const q = query(
      collection(db, 'chatMessages'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as ChatMessage)
          .sort((a, b) => getMessageTimeMs(a) - getMessageTimeMs(b));
        onUpdate(list);
      },
      (err) => {
        console.warn('Failed to subscribe to chat messages:', err);
        onUpdate([]);
      }
    );
  }

  // Non-admins issue rule-compliant queries matching senderUid, recipientUid, or broadcast ('all')
  const buckets = new Map<string, Map<string, ChatMessage>>();
  const emitMerged = () => {
    const merged = new Map<string, ChatMessage>();
    buckets.forEach((bucket) => {
      bucket.forEach((msg, id) => {
        merged.set(id, msg);
      });
    });
    const list = Array.from(merged.values()).sort(
      (a, b) => getMessageTimeMs(a) - getMessageTimeMs(b)
    );
    onUpdate(list);
  };

  const subscribeBucket = (key: string, q: ReturnType<typeof query>) =>
    onSnapshot(
      q,
      (snapshot) => {
        const next = new Map<string, ChatMessage>();
        snapshot.docs.forEach((d) => {
          const data = d.data() as ChatMessage;
          next.set(data.id || d.id, data);
        });
        buckets.set(key, next);
        emitMerged();
      },
      (err) => {
        console.warn(`Failed to subscribe to chat bucket (${key}):`, err);
        buckets.set(key, new Map());
        emitMerged();
      }
    );

  const unsubs = [
    subscribeBucket(
      'sent',
      query(collection(db, 'chatMessages'), where('senderUid', '==', uid), limit(100))
    ),
    subscribeBucket(
      'received',
      query(collection(db, 'chatMessages'), where('recipientUid', '==', uid), limit(100))
    ),
    subscribeBucket(
      'broadcast',
      query(collection(db, 'chatMessages'), where('recipientUid', '==', 'all'), limit(50))
    ),
  ];

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export async function markChatMessageAsRead(messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'chatMessages', messageId), {
      read: true,
    });
  } catch {
    // Non-fatal
  }
}
