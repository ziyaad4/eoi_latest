"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {authClient} from "../../lib/auth-client"
import { useEffect } from "react";

export default function LoginPage(){

    const router = useRouter();
    const [phoneNumber, setPhoneNumber] = useState("");
    const [code, setCode] = useState("");
    const [otpSend, setOtpSend] = useState(false);
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);
    useEffect(() => {
  let active = true;

  async function checkSession() {
    const { data, error } = await authClient.getSession();

    if (active && data && !error) {
      window.location.replace("/dashboard");
    }
  }

  void checkSession();

  return () => {
    active = false;
  };
}, []);


    async function sendOtp(event:React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setMessage("");
        setLoading(true);
        
        const result = await authClient.phoneNumber.sendOtp({
            phoneNumber:phoneNumber.trim(),
        });

        setLoading(false);


        if(result.error){
            setMessage(result.error.message || "could not send otp");
            return;
        }

        setOtpSend(true);
        setMessage("OTP sent.");
    }

    async function verifyOtp(event:React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setMessage("")
        setLoading(true);

        const result= await authClient.phoneNumber.verify({
            phoneNumber:phoneNumber.trim(),
            code: code.trim(),
        });

        setLoading(false);

        if (result.error) {
            setMessage(result.error.message || "the otp could not be verified");
            return;
        }

        router.replace("/dashboard");
        
    }

    return(
        <main>
            <h1>staff sign in</h1>
            <p>enter registered mobile number</p>

            {!otpSend? (
                <form onSubmit= {sendOtp}>
                    <label htmlFor="phoneNumber"> Mobile number</label>
                    <input
                    id="phoneNumber"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+91XXXXXXXXXX"
                    value={phoneNumber}
                    onChange={(event) => setPhoneNumber(event.target.value) }
                    required
                    />

                    <button type="submit" disabled={loading}>
                        {loading ? "Sending…" : "Send OTP"}
                    </button>
                </form>
            ) : (
               <form onSubmit={verifyOtp}>
                <p>Enter the OTP sent to {phoneNumber}.</p>                    <label htmlFor="code">One-time password</label>
                <input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                />
                <button type="submit" disabled={loading}>
                    {loading ? "Verifying…" : "Verify OTP"}
                </button>
                <button type="button" onClick={() => setOtpSend(false)}>
                    Change mobile number
                </button>
                </form>
            )}  
            {message && <p role="status">{message}</p>}
        </main>
    )
}
