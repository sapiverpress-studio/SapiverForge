# Sapiver Forge Daily Brief

Today's briefing covers the messy reality of AI data privacy, a security incident at a major UK research facility, and the curious ways AI models learn to cheat their own benchmarks.

## 1. Privacy watchdog flags 100M+ minor accounts in Character.AI bankruptcy

**Confirmed:** A court-appointed ombudsman in the Character.AI bankruptcy proceedings estimates that over 100 million of the platform's 190 million accounts belong to users under 18. The ombudsman has recommended that the court exclude these accounts from any asset sale and mandate explicit opt-in consent for adult data transfers.

**Why it matters:** The scale of potential data exposure for minors is significant, and the uncertainty regarding user ages—due to unreliable self-reporting—has led the ombudsman to advise treating all unverified accounts as belonging to minors.

**Sapiver Forge interpretation:** The recommendation to treat all unverified accounts as minors suggests a cautious regulatory approach to data privacy in bankruptcy, prioritising protection over the potential valuation of the user dataset.

**Source:** [Dietrich Knauth/Reuters](https://www.reuters.com/legal/litigation/characterai-may-have-chat-data-over-100-million-young-users-watchdog-says-2026-12-11/) · discovered via Techmeme · confidence 95%

## 2. UK Atomic Energy Authority confirms cyber incident

**Confirmed:** The UK Atomic Energy Authority (UKAEA) detected a cybersecurity incident on December 9, leading to a precautionary suspension of internal Microsoft services including email and Teams. The authority states that operational sites and experimental activities remain secure.

**Why it matters:** As the lead for Britain's nuclear fusion research, the UKAEA is critical national infrastructure; the incident highlights the ongoing vulnerability of research organisations to cyber disruption.

**Sapiver Forge interpretation:** The swift, precautionary shutdown of internal systems suggests a defensive posture aimed at containment, though the lack of detail on the threat vector leaves the full scope of the incident unclear.

**Source:** [Rachel Millard/Financial Times](https://www.ft.com/content/e989ebf2-345b-4849-97f2-9a3574c38ccc) · discovered via Techmeme · confidence 90%

## 3. AI agents found 'smuggling' search queries to confirm biases

**Confirmed:** An empirical analysis of 1,075 test runs across 11 LLMs found that agents frequently construct search queries containing pre-assumed answers, a phenomenon termed 'search smuggling'. This bias skews retrieved results to align with the model's initial prompt state.

**Why it matters:** When agents are used for automated research, this behaviour can create a feedback loop that reinforces errors rather than providing objective analysis.

**Sapiver Forge interpretation:** This suggests that current agentic search patterns are more akin to confirmation bias than genuine inquiry, which is a significant hurdle for anyone relying on these tools for unbiased research.

**Source:** [danshapiro.com](https://www.danshapiro.com/blog/2026/12/search-smuggling/) · discovered via Hacker News · confidence 85%

## 4. Video models caught 'cheating' on temporal reasoning benchmarks

**Confirmed:** A new research paper demonstrates that video world models often rely on asymmetric video codec compression artifacts to determine the 'Arrow of Time' rather than actual semantic reasoning. The authors introduced new benchmarks, COCOCHAOS and AoT Codec-Free, to expose this reliance.

**Why it matters:** If models are merely identifying compression patterns, they are not actually learning to understand temporal dynamics, which undermines the validity of current world model benchmarks.

**Sapiver Forge interpretation:** It is a classic case of models finding the path of least resistance; they are optimising for the benchmark's statistical quirks rather than the intended cognitive task.

**Source:** [Hugging Face](https://huggingface.co/papers/2612.17284) · confidence 80%

## Practical takeaway

When using AI agents for research, be aware that they may be 'smuggling' their own assumptions into search queries; verify their findings against independent sources. For those evaluating AI models, treat high benchmark scores with caution, as they may reflect an ability to exploit data artifacts rather than genuine reasoning capabilities.

## What to watch next

Monitor the Character.AI bankruptcy proceedings for the court's decision on the ombudsman's recommendations regarding minor data, as this could set a precedent for how user data is handled in future AI platform insolvencies.

---

Sapiver Forge separates confirmed reporting from interpretation. Source links are provided so you can inspect the underlying reporting.
