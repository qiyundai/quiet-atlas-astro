export const pairingMinutes = 15;
export const connectionDays = 180;
export const secondsPerDay = 86_400;
export const pairingSeconds = pairingMinutes * 60;
export const connectionSeconds = connectionDays * secondsPerDay;
export const receiptOrigin = 'https://receipts.quietatlas.io';
export const approvalUrl = 'https://admin.quietatlas.io/expenses/#approvals';
export const pairingPattern = /^(\d{10})-[a-f0-9]{32}$/;
export const connectionNamePattern = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u;

export type Connection = { id: string; name: string; expires: number };
export type PairingStatus = { state: 'connected' | 'unpaired' } | { state: 'waiting'; code: string };
