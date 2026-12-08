import { redirect } from 'next/navigation'

// The Consultancy section has been removed from the website: old links go to the home page.
export default function ConsultancyPage() {
  redirect('/')
}
