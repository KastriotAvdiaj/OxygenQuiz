import { Link } from "react-router-dom";
import { LegalPage } from "./legal-page";

/**
 * `/terms` — the terms every account is opened under (linked from sign-up). Plain language on
 * purpose. The part that carries weight for the site is "Your content": the uploader answers for
 * what they upload, and the site acts on notices (ADR 0053). "Messages between friends" states the rules
 * of docs/auth/messages.md (ADR 0058): change one, change the other. It covers what is true today;
 * the rest of docs/proposals/legal-and-compliance-for-launch.md §2.1 (minimum age for an account, governing law,
 * paid plans) and a lawyer's review are still to come — docs/deployment/known-issues.md,
 * "Copyright and takedowns".
 */
export const TermsPage = () => (
  <LegalPage title="Terms of use" updated="29 December 2026" version={2}>
    <section>
      <h2>Using Oxygen Quiz</h2>
      <p>
        By creating an account or using Oxygen Quiz you agree to these terms. If you don't agree, please don't use the
        site. You're responsible for what happens under your account, so keep your password to yourself.
      </p>
    </section>

    <section>
      <h2>Your content</h2>
      <p>
        You keep the rights to the quizzes, questions, images and videos you create. By putting them on Oxygen Quiz you
        let us store them, show them to the people you share them with (or to everyone, if you make them public), and
        make the copies and resized versions that takes. This permission ends when you delete them, except for copies
        already in other people's quiz history or that we need to keep by law.
      </p>
      <p>You promise that:</p>
      <ul>
        <li>
          you made everything you upload, or have permission to use it the way you're using it — including the rights
          of the people who appear in it;
        </li>
        <li>it doesn't break the law, and isn't hateful, sexual, or meant to harass anyone;</li>
        <li>
          if you're a Teacher, the pupils' names you enter in a class are first names or nicknames only, entered with
          your school's permission.
        </li>
      </ul>
      <p>
        <strong>You are responsible for what you upload.</strong> If someone makes a claim against Oxygen Quiz because
        of content you uploaded — for example, a copyright owner whose film you used — you agree to cover the costs that
        claim causes us, including reasonable legal fees.
      </p>
    </section>

    <section>
      <h2>Messages between friends</h2>
      <p>
        You can write private messages to your friends <strong>if you're 16 or over</strong>. We ask for your birth year
        once, before your first conversation, and you promise to answer truthfully. If you turn 16 this year, messages
        open for you in January.
      </p>
      <p>
        Don't use messages to threaten or harass anyone, to send sexual or hateful content, or to send spam. If you get
        a message like that, report it.
      </p>
      <ul>
        <li>
          <strong>Who reads them.</strong> Our moderators don't read your conversations. If one of you reports a
          message, they see a copy of that message and up to 10 before it, from both of you.
        </li>
        <li>
          <strong>What a report can lead to.</strong> We may warn the person who sent the message or close their
          account. We tell the person who reported it what we decided.
        </li>
        <li>
          <strong>How long we keep them.</strong> Messages are deleted after 90 days, so don't rely on them to store
          anything. If either of you closes your account, the conversation is deleted for both of you when that account
          is erased. The copy in a report is kept until a moderator has decided, and then deleted.
        </li>
      </ul>
    </section>

    <section>
      <h2>Questions written with AI</h2>
      <p>
        The quiz creator can draft questions with AI. Those drafts can be wrong. You review them before you save, and
        once saved they're your content like any other.
      </p>
    </section>

    <section>
      <h2>Copyright notices and removals</h2>
      <p>
        We act on copyright notices as described on the <Link to="/copyright">Copyright</Link> page: material that is
        reported and found to infringe is removed, and its uploader is told. We may also remove content, hold a quiz, or
        close an account that breaks these terms. Accounts that keep uploading other people's work will be closed.
      </p>
    </section>

    <section>
      <h2>The service</h2>
      <p>
        Oxygen Quiz is provided as it is. We work to keep it running and your content safe, but we can't promise it will
        always be available or free of mistakes, and we aren't liable for losses that come from using it, as far as the
        law allows. We may change or stop parts of the site.
      </p>
    </section>

    <section>
      <h2>Changes</h2>
      <p>
        If we change these terms in a way that matters, we'll say so on the site before the change takes effect. Using
        Oxygen Quiz after that means you accept the new terms.
      </p>
    </section>
  </LegalPage>
);

export default TermsPage;
