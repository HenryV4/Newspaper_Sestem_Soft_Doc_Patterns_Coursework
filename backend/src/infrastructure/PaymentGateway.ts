import { randomBytes } from 'node:crypto';
import type { CardDTO } from '../domain/dto';
import { AppError, badRequest } from '../domain/errors';
import type { IPaymentGateway } from '../domain/patterns';

export const DECLINED_TEST_CARD_SUFFIX = '0002';

function luhnValid(num: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export function validateCard(card: CardDTO): string {
  const number = String(card?.cardNumber ?? '').replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(number) || !luhnValid(number)) throw badRequest('Invalid card number');
  const month = Number(card.expiryMonth);
  const year = Number(card.expiryYear) < 100 ? 2000 + Number(card.expiryYear) : Number(card.expiryYear);
  if (!Number.isInteger(month) || month < 1 || month > 12) throw badRequest('Invalid expiry month');
  const now = new Date();
  if (!Number.isInteger(year) || year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)) {
    throw badRequest('Card has expired');
  }
  if (!/^\d{3,4}$/.test(String(card.cvv ?? ''))) throw badRequest('Invalid CVV');
  if (!String(card.cardHolder ?? '').trim()) throw badRequest('Card holder is required');
  return number;
}

/** Simulated payment provider. Card 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined. */
export class SimulatedPaymentGateway implements IPaymentGateway {
  charge(amount: number, cardData: CardDTO): string {
    const number = validateCard(cardData);
    if (amount < 0) throw badRequest('Invalid amount');
    if (number.endsWith(DECLINED_TEST_CARD_SUFFIX)) {
      throw new AppError(402, 'Payment declined by the issuing bank', 'PAYMENT_DECLINED');
    }
    return `gw_tx_${randomBytes(5).toString('hex')}`;
  }

  payout(amount: number, cardData: CardDTO): string {
    const number = validateCard(cardData);
    if (amount <= 0) throw badRequest('Invalid payout amount');
    if (number.endsWith(DECLINED_TEST_CARD_SUFFIX)) {
      throw new AppError(402, 'Payout declined by the card issuer', 'PAYMENT_DECLINED');
    }
    return `gw_po_${randomBytes(5).toString('hex')}`;
  }
}
