import { Link } from "react-router-dom";
import { CopyrightNoticeForm } from "@/features/copyright/components/copyright-notice-form";
import { LegalPage } from "./legal-page";

/**
 * `/copyright` — the copyright policy and the takedown channel (docs/media/copyright.md, ADR 0052).
 * Two readers: an author deciding what they may upload (the video editor's "What can I upload?"
 * links here), and a rights holder whose work is on the site, who sends a notice from the form at
 * the bottom without an account.
 */
export const CopyrightPage = () => (
  <LegalPage title="Copyright" updated="12 December 2026">
    <section>
      <h2>What you can upload</h2>
      <p>
        Everything on Oxygen Quiz is uploaded by the people who write the quizzes, and each of them answers for what
        they upload. Use only what you made or have permission to use:
      </p>
      <ul>
        <li>video you filmed and pictures you took yourself;</li>
        <li>
          material from free libraries whose licence allows it — Pexels, Pixabay, or Wikimedia Commons under CC0, CC BY
          or CC BY-SA (with the credit the licence asks for);
        </li>
        <li>
          works in the public domain. Careful with old films: one that is free in the United States may still be
          protected here, where a film stays protected until 70 years after its director, writers and composer have
          died.
        </li>
      </ul>
      <p>
        Clips from films, series, TV shows and music videos are not yours to upload, however short — and neither is a
        video someone else posted on YouTube, TikTok or anywhere else. Being able to download it doesn't mean you may
        use it.
      </p>
      <p>
        When you upload a video you confirm that you filmed it or have the right to use it. That confirmation is
        recorded. See the <Link to="/terms">Terms of use</Link> for what it means if it isn't true.
      </p>
    </section>

    <section>
      <h2>If your work is on Oxygen Quiz</h2>
      <p>
        Send us a notice with the form below. A moderator reviews every notice. If it's complete and the material is
        yours, we take it down — it's removed from every question and quiz that uses it, and the same file can't be
        uploaded again — and tell the person who uploaded it. Either way, we email you what we decided.
      </p>
      <p>
        So that we can find the material and act on your claim, the notice needs your name and email, the work that is
        yours, a link to where it appears, and two statements, signed with your typed name. If several items are
        affected, list them all in one notice.
      </p>
    </section>

    <section>
      <h2>Repeated notices</h2>
      <p>
        We keep a count of notices upheld against each account. An account that keeps uploading other people's work
        will be closed.
      </p>
    </section>

    <section id="notice" className="scroll-mt-20">
      <h2>Send a copyright notice</h2>
      <CopyrightNoticeForm />
    </section>
  </LegalPage>
);

export default CopyrightPage;
