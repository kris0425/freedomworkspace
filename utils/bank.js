/**
 * 銀行與貸款系統（寫入 data/bank.json 持久化）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'bank.json');

const LOAN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function load() {
  try {
    if (existsSync(FILE)) {
      const { bankBalances: bb, loans: l, loanHistoryCount: lhc } = JSON.parse(readFileSync(FILE, 'utf-8'));
      const loanData = Object.entries(l || {}).map(([k, v]) => [
        String(k),
        {
          amount: Number(v.amount),
          totalOwed: Number(v.totalOwed),
          borrowedAt: Number(v.borrowedAt),
          dueAt: Number(v.dueAt) || Number(v.borrowedAt) + LOAN_DAYS_MS,
        },
      ]);
      return {
        bankBalances: new Map(Object.entries(bb || {}).map(([k, v]) => [String(k), Number(v)])),
        loans: new Map(loanData),
        loanHistoryCount: new Map(Object.entries(lhc || {}).map(([k, v]) => [String(k), Number(v)])),
      };
    }
  } catch {}
  return { bankBalances: new Map(), loans: new Map(), loanHistoryCount: new Map() };
}

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(
      FILE,
      JSON.stringify(
        {
          bankBalances: Object.fromEntries(bankBalances),
          loans: Object.fromEntries(loans),
          loanHistoryCount: Object.fromEntries(loanHistoryCount),
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch (e) {
    console.error('儲存銀行資料失敗:', e.message);
  }
}

const { bankBalances, loans, loanHistoryCount } = load();

export const LOAN_INTEREST = 0.03; // 3% 利息
export const MAX_LOAN = 50000;
export const MAX_LOAN_COUNT = 5;
export const LOAN_DAYS = 14;

function uid(userId) {
  return String(userId);
}

export function getBankBalance(userId) {
  return bankBalances.get(uid(userId)) || 0;
}

export function setBankBalance(userId, amount) {
  const u = uid(userId);
  const v = Math.max(0, amount);
  if (v === 0) bankBalances.delete(u);
  else bankBalances.set(u, v);
  save();
}

export function addBankBalance(userId, amount) {
  const u = uid(userId);
  setBankBalance(u, getBankBalance(u) + amount);
}

export function getLoan(userId) {
  return loans.get(uid(userId)) || null;
}

export function hasLoan(userId) {
  const u = uid(userId);
  return loans.has(u) && loans.get(u).totalOwed > 0;
}

export function getLoanHistoryCount(userId) {
  return loanHistoryCount.get(uid(userId)) || 0;
}

export function borrow(userId, amount) {
  const u = uid(userId);
  const count = loanHistoryCount.get(u) || 0;
  if (count >= MAX_LOAN_COUNT) return { ok: false, reason: `每人最多貸款 ${MAX_LOAN_COUNT} 次，你已用畢` };
  if (loans.has(u)) return { ok: false, reason: '你已有未還清的貸款' };
  if (amount > MAX_LOAN) return { ok: false, reason: `單次最多貸款 ${MAX_LOAN}` };
  const now = Date.now();
  const totalOwed = Math.floor(amount * (1 + LOAN_INTEREST));
  loans.set(u, {
    amount,
    totalOwed,
    borrowedAt: now,
    dueAt: now + LOAN_DAYS_MS,
  });
  save();
  return { ok: true, totalOwed, dueAt: now + LOAN_DAYS_MS };
}

export function isLoanOverdue(userId) {
  const u = uid(userId);
  const loan = loans.get(u);
  if (!loan || loan.totalOwed <= 0) return false;
  return Date.now() > loan.dueAt;
}

/** 逾期未還：移除以送入監獄，回傳原本欠款 */
export function clearOverdueLoan(userId) {
  const u = uid(userId);
  const loan = loans.get(u);
  if (!loan || loan.totalOwed <= 0 || Date.now() <= loan.dueAt) return null;
  const owed = loan.totalOwed;
  loans.delete(u);
  loanHistoryCount.set(u, (loanHistoryCount.get(u) || 0) + 1);
  save();
  return owed;
}

export function repay(userId, amount) {
  const u = uid(userId);
  const loan = loans.get(u);
  if (!loan || loan.totalOwed <= 0) return { ok: false, reason: '你沒有未還貸款' };
  const pay = Math.min(amount, loan.totalOwed);
  loan.totalOwed -= pay;
  if (loan.totalOwed <= 0) {
    loans.delete(u);
    loanHistoryCount.set(u, (loanHistoryCount.get(u) || 0) + 1);
  }
  save();
  return { ok: true, paid: pay, remaining: loan.totalOwed };
}

/** 重置整個銀行系統（清空存款、貸款、紀錄） */
export function resetAllBank() {
  bankBalances.clear();
  loans.clear();
  loanHistoryCount.clear();
  save();
}
