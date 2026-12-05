"use client";

import styles from "./PaymentEntry.module.css";

export default function OfflinePaymentForm({
  action,
  bookingAmountRupees,
}: {
  action: (formData: FormData) => void | Promise<void>;
  bookingAmountRupees: string;
}) {
  return (
    <form action={action} className={styles.form}>
      <label>
        Payment purpose
        <select name="purpose" defaultValue="BOOKING">
          <option value="BOOKING">Booking amount</option>
        </select>
      </label>
      <label>
        Amount received (₹)
        <input
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          value={bookingAmountRupees}
          readOnly
          aria-readonly="true"
          style={{ opacity: 0.78, cursor: "not-allowed" }}
          required
        />
      </label>
      <label>
        Payment method
        <select name="method" defaultValue="CHEQUE">
          <option value="CHEQUE">Cheque</option>
          <option value="DEMAND_DRAFT">Demand draft</option>
          <option value="BANK_TRANSFER">Bank transfer</option>
          <option value="CASH">Cash</option>
          <option value="UPI">UPI</option>
          <option value="OTHER">Other</option>
        </select>
      </label>
      <label>
        Instrument / transaction number
        <input name="instrumentNumber" maxLength={191} />
      </label>
      <label>
        Instrument date
        <input name="instrumentDate" type="date" />
      </label>
      <label>
        Bank name
        <input name="bankName" maxLength={191} />
      </label>
      <label>
        Branch
        <input name="branch" maxLength={191} />
      </label>
      <label className={styles.full}>
        Remarks
        <textarea name="remarks" rows={3} maxLength={1000} />
      </label>
      <button className={styles.primaryButton}>
        Record payment for Finance verification
      </button>
    </form>
  );
}
