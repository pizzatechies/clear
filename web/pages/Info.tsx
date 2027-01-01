import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CREDIT, PRICE_PER_DAY } from '../../shared/catalog.ts'
import { useTitle } from '../components/Page.tsx'
import { ksh, showPhone } from '../format.ts'
import { useSession } from '../session.tsx'

function Text({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title)
  return <div className="wrap narrow text"><h1>{title}</h1>{children}</div>
}

function Support() {
  const { config } = useSession()
  if (!config?.supportPhone) return <>Contact the Clear team</>
  return <>Call or WhatsApp us on <a href={`https://wa.me/${config.supportPhone}`}>{showPhone(config.supportPhone)}</a></>
}

export function About() {
  return (
    <Text title="About Clear">
      <p>Clear helps retailers, wholesalers and individuals in Kenya sell stock they need to move, and helps buyers get it at clearance prices.</p>
      <h2>No one in the middle</h2>
      <p>Buyers and sellers talk to each other directly. Clear takes no commission, and the money for the goods never passes through us.</p>
      <h2>What it costs</h2>
      <p>Selling is free. Browsing is free. Buyers pay {ksh(PRICE_PER_DAY)} a day, only on the days they want, to see who is selling and how to reach them.</p>
      <h2>Buy safely</h2>
      <ul>
        <li>See the goods before you pay, and meet in a busy public place or at the shop.</li>
        <li>Do not send a deposit to someone you have not met.</li>
        <li>Check expiry dates, and ask for a receipt when you buy from a shop.</li>
        <li>A verified badge means we have checked who the seller is. It is not a promise about the goods.</li>
        <li>If a listing looks wrong, report it from its page.</li>
      </ul>
      <h2>Who made it</h2>
      <p className="made-by">
        {CREDIT.text} <a href={CREDIT.url} target="_blank" rel="noopener">{CREDIT.name}</a>, a software studio and academy.
      </p>
      <h2>Help</h2>
      <p><Support /> for payments, a lost password or a problem with a listing.</p>
    </Text>
  )
}

export function Terms() {
  return (
    <Text title="Terms of use">
      <p>By using Clear you agree to these terms.</p>
      <h2>What Clear does</h2>
      <p>Clear shows listings written by sellers and puts buyers in touch with them. We do not own, check, store or deliver the goods, and we are not part of any sale. The deal, the payment, delivery, returns and any dispute are between the buyer and the seller.</p>
      <h2>Subscription</h2>
      <ul>
        <li>Access to sellers’ contacts costs {ksh(PRICE_PER_DAY)} for each 24 hours, paid in advance by M-Pesa.</li>
        <li>It starts when the payment is confirmed. Days bought while you still have access are added to the end.</li>
        <li>It does not renew by itself.</li>
        <li>If you paid and your access did not open, contact us with the M-Pesa code and we will put it right.</li>
      </ul>
      <h2>Selling</h2>
      <ul>
        <li>Selling is free and open to retailers, wholesalers and individuals.</li>
        <li>List only goods you own or are allowed to sell, with true photos, prices and quantities. State faults and expiry dates.</li>
        <li>Mark goods sold when they are gone.</li>
        <li>Put your contact details on your seller profile, not in the listing.</li>
        <li>Do not list stolen, counterfeit, expired, recalled or illegal goods, weapons, drugs, prescription medicine, or live wild animals.</li>
      </ul>
      <h2>Accounts</h2>
      <p>Use your own phone number and keep your password to yourself. We can remove listings and block accounts that break these terms or put people at risk. You can delete your account at any time from the account page.</p>
      <h2>Contacts</h2>
      <p>Use sellers’ contacts only to ask about their stock. Do not collect, resell or send bulk messages to them.</p>
      <h2>Responsibility</h2>
      <p>We work to keep Clear running and honest, but we cannot promise that every listing is accurate or that the service never stops. Nothing here takes away rights you have under Kenyan law.</p>
    </Text>
  )
}

export function Privacy() {
  return (
    <Text title="Privacy policy">
      <p>This says what Clear keeps about you and who sees it.</p>
      <h2>What we keep</h2>
      <ul>
        <li>Your name, phone number and password. The password is stored scrambled, so nobody can read it.</li>
        <li>If you sell: your seller profile, listings and photos. Location data inside photos is removed when you upload them.</li>
        <li>If you subscribe: the date, amount, M-Pesa number and M-Pesa code of each payment. We never see your PIN.</li>
        <li>Reports you send about listings.</li>
      </ul>
      <h2>Who sees it</h2>
      <ul>
        <li>Everyone sees listings with the seller’s county and type.</li>
        <li>Only subscribed buyers see a seller’s name, phone, WhatsApp and location.</li>
        <li>Safaricom receives the phone number and amount when you pay by M-Pesa.</li>
        <li>The Clear team sees accounts, payments and reports in order to help people and stop fraud.</li>
      </ul>
      <p>We do not sell your details and there are no adverts or tracking.</p>
      <h2>On your phone</h2>
      <p>We store one item to keep you signed in, and your unfinished listing so you do not lose it.</p>
      <h2>Your choices</h2>
      <p>You can correct your seller profile at any time. To delete everything, open <Link to="/account">your account</Link>, choose Delete account and confirm with your password. Your listings, photos and profile go at once. Payment records stay, without your name or number, because we must keep accounts.</p>
      <p>Kenya’s Data Protection Act gives you the right to see, correct and delete your data, and to complain to the Office of the Data Protection Commissioner.</p>
      <p><Support /> for anything about your data.</p>
    </Text>
  )
}

export function NotFound() {
  return (
    <Text title="Page not found">
      <p>This page does not exist, or it has moved.</p>
      <Link className="button" to="/">Browse stock</Link>
    </Text>
  )
}
