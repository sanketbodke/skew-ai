import type { ArticleDetail } from "@/lib/news/types";

/**
 * Placeholder fixtures standing in for the Supabase read until the scrape and
 * analysis pipelines exist. Copy and framing splits are transcribed from the
 * design references (`public/ui-design/02-homepage.png` and
 * `03-news-details-page.png`); the percentages there do not always total 100,
 * so they are corrected here — the pipeline enforces the same rule
 * (AGENTS.md §19).
 *
 * These are full `ArticleDetail` records so every home card resolves to a real
 * details page. `HomeArticle` is a structural subset, so the home grid reads the
 * same list. Images come from picsum.photos so the grid is populated without
 * shipping binaries; `next.config.ts` allow-lists that host.
 */

const image = (seed: string) => `https://picsum.photos/seed/${seed}/800/450`;

/** Shown wherever framing is displayed; the same text the pipeline will store. */
const DISCLAIMER =
  "Political framing is AI-estimated from the article text alone. It reflects how this story is written, not an objective judgement of the publisher or the events described.";

const MODEL = "gpt-4o-mini";

export const MOCK_ARTICLES: ArticleDetail[] = [
  {
    id: "trump-iran-peace-proposal",
    title:
      "Trump Sends Iran Revised Peace Proposal With Tougher Terms: Report",
    url: "https://www.reuters.com/world/middle-east/",
    imageUrl: image("skew-iran"),
    publishedAt: "2026-06-01T14:20:00Z",
    analyzedAt: "2026-06-01T14:52:00Z",
    source: { id: "reuters", name: "Reuters" },
    rawText: `The Trump administration has sent Iran a revised nuclear deal proposal that includes tougher terms on uranium enrichment and stronger verification measures, according to a report published Saturday.

The new proposal, delivered through intermediaries in Oman, requires Iran to halt all uranium enrichment on its soil and ship its stockpile of enriched uranium out of the country. It also demands unrestricted access for international inspectors to all Iranian nuclear facilities, including military sites.

"This is a take-it-or-leave-it proposal," a senior administration official said. "The President wants a deal, but he will not accept a weak agreement that puts America or our allies at risk."

Iran has not yet officially responded to the proposal. However, Iranian Foreign Minister Hossein Amir-Abdollahian said last week that any deal must respect Iran's right to peaceful nuclear energy and include the lifting of all U.S. sanctions.

The revised proposal comes after several rounds of indirect talks between U.S. and Iranian officials failed to produce a breakthrough. The Trump administration has warned that if diplomacy fails, it is prepared to take other action to prevent Iran from obtaining a nuclear weapon.

European allies have urged both sides to continue negotiations. "We believe diplomacy is still the best path forward," said a spokesperson for the EU's foreign policy chief.

Israel, which has long opposed the 2015 nuclear deal with Iran, praised the Trump administration's tougher stance. "This is the kind of leadership that was missing in the past," said Israeli Prime Minister Benjamin Netanyahu in a statement.

The fate of the proposal now rests with Iran, as global attention remains focused on whether a new nuclear agreement can be reached — or if tensions will escalate further.`,
    analysis: {
      sentimentScore: -0.32,
      sentimentLabel: "negative",
      biasLabel: "right",
      leftPercentage: 20,
      centerPercentage: 31,
      rightPercentage: 49,
      confidence: 0.78,
      summary: `The Trump administration has sent Iran a revised nuclear deal proposal with tougher terms, including a complete halt to uranium enrichment and the removal of enriched uranium stockpiles.

The proposal also demands unrestricted inspector access to all nuclear sites, including military facilities.

Iran has not responded officially but says any deal must respect its right to peaceful nuclear energy and include sanctions relief.

The U.S. warns it is prepared to take other action if diplomacy fails, while European allies urge continued negotiations.

Israel supports the tougher stance, praising the administration's determination to prevent Iran from acquiring nuclear weapons.`,
      framingNotes:
        "The article leads with the administration's demands and quotes an unnamed official at length before Iran's position appears. Supportive reaction from Israel is quoted directly, while European calls for diplomacy are paraphrased, giving the tougher stance more room on the page.",
      loadedTerms: [
        "take-it-or-leave-it",
        "tougher terms",
        "weak agreement",
        "escalate further",
      ],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "grapes-superfood-review",
    title:
      "Researchers Make Case for Grapes as a ‘Superfood’ After Review of Health Evidence",
    url: "https://www.npr.org/sections/health/",
    imageUrl: image("skew-grapes"),
    publishedAt: "2026-06-01T13:05:00Z",
    analyzedAt: "2026-06-01T13:38:00Z",
    source: { id: "npr", name: "NPR" },
    rawText: `A team of nutrition researchers has published a review arguing that grapes deserve a place alongside blueberries and leafy greens in the loosely defined category of "superfoods."

The review pooled findings from more than 60 studies published over the past two decades, covering cardiovascular markers, gut bacteria composition and measures of inflammation. The authors report consistent, if modest, associations between regular grape consumption and improved cholesterol profiles.

"We are not claiming grapes cure anything," said the lead author. "What we are saying is that the evidence base is broader than most people assume, and it is time to stop treating grapes as simply a sugary snack."

Other nutrition scientists urged caution. Several of the studies included in the review were small, short in duration, or funded in part by industry groups, which the authors acknowledge in their limitations section.

Dietitians interviewed for this story said the practical advice has not changed much. Eating a wider variety of fruit is beneficial, and grapes are an easy addition, but no single food substitutes for an overall dietary pattern.

The review was published in a peer-reviewed nutrition journal and is available without a subscription.`,
    analysis: {
      sentimentScore: 0.41,
      sentimentLabel: "positive",
      biasLabel: "mixed",
      leftPercentage: 18,
      centerPercentage: 42,
      rightPercentage: 40,
      confidence: 0.62,
      summary: `Researchers reviewed more than 60 studies and argue grapes belong in the "superfood" category alongside blueberries and leafy greens.

The review reports consistent but modest associations with improved cholesterol profiles, gut bacteria composition and inflammation markers.

The lead author stresses the findings do not show grapes cure anything, only that the evidence base is broader than assumed.

Independent scientists note many included studies were small, short, or partly industry-funded, a limitation the authors acknowledge.

Dietitians say the practical advice is unchanged: eat a wider variety of fruit, since no single food replaces an overall dietary pattern.`,
      framingNotes:
        "The headline adopts the researchers' framing with scare quotes, then the body walks it back with independent caution and funding caveats. The overall structure is claim-then-check rather than advocacy.",
      loadedTerms: ["superfood", "sugary snack"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "cern-beyond-standard-model",
    title: "CERN Finds High-Significance Hint of Physics Beyond Standard Model",
    url: "https://www.bbc.com/news/science-environment",
    imageUrl: image("skew-cern"),
    publishedAt: "2026-06-01T11:45:00Z",
    analyzedAt: "2026-06-01T12:19:00Z",
    source: { id: "bbc-news", name: "BBC News" },
    rawText: `Physicists at CERN have reported a measurement that does not fit the Standard Model of particle physics, the framework that has described the behaviour of fundamental particles for half a century.

The result concerns the rate at which a rare particle decay occurs. The measured rate sits above the predicted value at a statistical significance the collaboration describes as high, though still short of the five-sigma threshold physicists conventionally require to claim a discovery.

"We have seen promising cracks before that closed once we collected more data," one of the collaboration's spokespeople said. "This one has survived longer than most, which is why we are talking about it publicly."

If the measurement holds, it would point to particles or forces that the Standard Model does not include. Theorists have proposed several candidate explanations, none of which has yet been tested directly.

The collaboration plans to roughly triple its dataset over the next two years of running. Independent confirmation from a second experiment would be needed before the result is treated as established.

The findings were presented at a seminar and submitted to a peer-reviewed journal.`,
    analysis: {
      sentimentScore: 0.28,
      sentimentLabel: "positive",
      biasLabel: "center",
      leftPercentage: 18,
      centerPercentage: 60,
      rightPercentage: 22,
      confidence: 0.85,
      summary: `CERN physicists measured a rare particle decay occurring more often than the Standard Model predicts.

The significance is described as high but still below the five-sigma threshold conventionally required to claim a discovery.

A collaboration spokesperson notes earlier promising anomalies have closed as more data arrived, though this one has persisted longer.

If confirmed, the result would point to particles or forces outside the Standard Model, with several untested theoretical explanations proposed.

The collaboration plans to triple its dataset within two years, and independent confirmation would be required before the result is treated as established.`,
      framingNotes:
        "Technical reporting that foregrounds uncertainty: the significance threshold, the prior history of anomalies, and the confirmation requirement all appear before any speculation about new physics.",
      loadedTerms: ["promising cracks"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "brooklyn-rivera-nicaragua",
    title:
      "Indigenous Leader Brooklyn Rivera Dies in Nicaragua After Nearly 3 Years of Detention",
    url: "https://apnews.com/hub/nicaragua",
    imageUrl: image("skew-nicaragua"),
    publishedAt: "2026-06-01T10:30:00Z",
    analyzedAt: "2026-06-01T11:02:00Z",
    source: { id: "associated-press", name: "Associated Press" },
    rawText: `A veteran Indigenous rights leader has died in Nicaragua after nearly three years in detention, according to relatives and two Indigenous organisations that worked with him.

He had spent decades advocating for land rights on the country's Caribbean coast and had served in the national assembly before being stripped of his seat. Relatives said he was detained without a public trial and that access to him was restricted throughout.

Government officials have not commented on the death. State media did not carry the news in the hours after it was reported.

Human rights organisations that track detentions in the country said his case was among dozens involving political opponents, religious figures and community leaders held under similar conditions.

"He was the person communities called when the state took their land," said one colleague, who asked not to be named for fear of reprisal.

Regional bodies have repeatedly called for the release of those detained on political grounds. Nicaragua's government has rejected the criticism as foreign interference.`,
    analysis: {
      sentimentScore: -0.68,
      sentimentLabel: "negative",
      biasLabel: "left",
      leftPercentage: 54,
      centerPercentage: 28,
      rightPercentage: 18,
      confidence: 0.71,
      summary: `An Indigenous rights leader has died in Nicaragua after nearly three years in detention, according to relatives and Indigenous organisations.

He spent decades advocating for land rights on the Caribbean coast and had served in the national assembly before losing his seat.

Relatives say he was detained without a public trial and that access to him was restricted throughout.

Government officials have not commented, and state media did not carry the news in the hours after it was reported.

Human rights groups place his case among dozens of detentions of political opponents, religious figures and community leaders.`,
      framingNotes:
        "Sourcing runs through relatives, Indigenous organisations and human rights groups; the government appears only through its silence and a prior blanket rejection. That imbalance is partly a product of the access restrictions the article itself describes.",
      loadedTerms: [
        "stripped of his seat",
        "fear of reprisal",
        "foreign interference",
      ],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "un-security-council-lebanon",
    title:
      "UN Security Council to Hold Emergency Meeting as Israel Pushes Deeper into Lebanon",
    url: "https://www.aljazeera.com/news/",
    imageUrl: image("skew-lebanon"),
    publishedAt: "2026-06-01T09:15:00Z",
    analyzedAt: "2026-06-01T09:47:00Z",
    source: { id: "al-jazeera", name: "Al Jazeera" },
    rawText: `The United Nations Security Council will convene an emergency session after Israeli ground forces advanced further into southern Lebanon, diplomats said.

The session was requested by three council members and is expected to focus on civilian displacement and the status of the peacekeeping mission operating in the area.

Aid agencies report that tens of thousands of people have left border villages in recent days. Several health facilities have suspended services, citing damage to access roads and shortages of fuel.

Israel's military said the operation targets weapons infrastructure and that it issues warnings before striking populated areas. Lebanese officials disputed the characterisation and said civilian areas have been hit.

Diplomats acknowledged that a binding resolution is unlikely given divisions among permanent members. Previous sessions on the conflict have ended with statements rather than enforceable measures.

The peacekeeping mission has said its positions have been affected by nearby fighting and has repeated calls for both sides to respect its mandate.`,
    analysis: {
      sentimentScore: -0.55,
      sentimentLabel: "negative",
      biasLabel: "right",
      leftPercentage: 22,
      centerPercentage: 35,
      rightPercentage: 43,
      confidence: 0.66,
      summary: `The UN Security Council will hold an emergency session after Israeli ground forces advanced further into southern Lebanon.

The session, requested by three council members, is expected to focus on civilian displacement and the peacekeeping mission's status.

Aid agencies report tens of thousands have left border villages, with several health facilities suspending services.

Israel's military says the operation targets weapons infrastructure and that warnings precede strikes near populated areas; Lebanese officials dispute this.

Diplomats expect statements rather than a binding resolution, given divisions among permanent members.`,
      framingNotes:
        "Both military and humanitarian claims are attributed rather than asserted, but the sequencing places displacement figures before the military's explanation, which shapes how the operation reads.",
      loadedTerms: ["pushes deeper", "weapons infrastructure"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "oil-prices-opec-output",
    title: "Oil Prices Dip as OPEC+ Considers Output Increase Amid Weak Demand",
    url: "https://www.bloomberg.com/energy",
    imageUrl: image("skew-oil"),
    publishedAt: "2026-06-01T08:40:00Z",
    analyzedAt: "2026-06-01T09:11:00Z",
    source: { id: "bloomberg", name: "Bloomberg" },
    rawText: `Crude prices fell in early trading as traders positioned for an OPEC+ meeting at which several members are expected to argue for raising output quotas.

Benchmark contracts slipped for a third consecutive session. Analysts attributed the move to a combination of softer manufacturing data from major importers and expectations that the group will loosen supply restraints.

"The market is trading the meeting, not the fundamentals," one commodities strategist said. "If the increase lands smaller than expected, this reverses quickly."

Delegates have signalled disagreement within the group. Producers with spare capacity favour higher quotas to defend market share, while those operating near capacity prefer to hold the line and support prices.

Refining margins have narrowed in recent weeks, another sign of demand cooling faster than forecasters expected at the start of the year.

The group meets later this week. No decision has been announced.`,
    analysis: {
      sentimentScore: -0.12,
      sentimentLabel: "neutral",
      biasLabel: "center",
      leftPercentage: 25,
      centerPercentage: 50,
      rightPercentage: 25,
      confidence: 0.8,
      summary: `Crude prices fell for a third session as traders positioned ahead of an OPEC+ meeting on output quotas.

Analysts attribute the move to softer manufacturing data from major importers and expectations the group will loosen supply restraints.

One strategist notes the market is trading the meeting rather than fundamentals, and a smaller-than-expected increase could reverse the move.

Delegates have signalled disagreement: producers with spare capacity favour higher quotas, while those near capacity prefer to support prices.

Narrowing refining margins suggest demand is cooling faster than forecast at the start of the year.`,
      framingNotes:
        "Market reporting built on attributed analyst commentary and data points. Both sides of the internal OPEC+ disagreement are given equal space, and no decision is treated as settled.",
      loadedTerms: ["defend market share"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "spacex-starship-test-flight",
    title: "SpaceX Launches Starship Test Flight in Milestone for Mars Program",
    url: "https://www.reuters.com/technology/space/",
    imageUrl: image("skew-starship"),
    publishedAt: "2026-06-01T07:55:00Z",
    analyzedAt: "2026-06-01T08:26:00Z",
    source: { id: "reuters", name: "Reuters" },
    rawText: `SpaceX launched another Starship test flight early Monday, completing several objectives the company had missed on previous attempts.

The vehicle lifted off from the company's coastal launch site and reached the planned suborbital trajectory. Engineers confirmed a successful engine relight in space, a step required for missions beyond low Earth orbit.

The upper stage was destroyed during descent, which the company had listed as an acceptable outcome for this flight. "Every one of these tests buys us data we cannot get on the ground," a company engineer said on the launch broadcast.

The programme is central to a NASA contract for crewed lunar landings, and the agency has said the schedule depends on demonstrating in-orbit propellant transfer, which has not yet been attempted at full scale.

Environmental groups near the launch site have raised concerns about debris and wildlife impacts, and regulators have required additional monitoring after previous flights.

The company has not confirmed a date for the next launch.`,
    analysis: {
      sentimentScore: 0.52,
      sentimentLabel: "positive",
      biasLabel: "mixed",
      leftPercentage: 12,
      centerPercentage: 45,
      rightPercentage: 43,
      confidence: 0.59,
      summary: `SpaceX launched another Starship test flight, completing several objectives missed on previous attempts.

The vehicle reached its planned suborbital trajectory and achieved an engine relight in space, a step required for missions beyond low Earth orbit.

The upper stage was destroyed during descent, an outcome the company had listed as acceptable for this flight.

The programme underpins a NASA contract for crewed lunar landings, with the schedule dependent on an untested full-scale propellant transfer.

Environmental groups near the launch site have raised debris and wildlife concerns, prompting additional regulatory monitoring.`,
      framingNotes:
        "The headline frames the flight as a milestone and the company's own broadcast supplies the interpretive quote, but the article also carries the vehicle loss, the outstanding NASA dependency, and environmental objections.",
      loadedTerms: ["milestone", "buys us data"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "apple-ai-features",
    title: "Apple Unveils AI-Powered Features Across iPhone, iPad and Mac",
    url: "https://www.theguardian.com/technology",
    imageUrl: image("skew-apple"),
    publishedAt: "2026-06-01T06:30:00Z",
    analyzedAt: "2026-06-01T07:04:00Z",
    source: { id: "the-guardian", name: "The Guardian" },
    rawText: `Apple has announced a set of AI features spanning its phone, tablet and desktop operating systems, arriving in a software update later this year.

The features include on-device summarisation of notifications and documents, a rewritten search experience, and developer access to the underlying models. The company said most requests run locally, with larger requests routed to servers it describes as privacy-preserving.

Privacy researchers said the local-first design is meaningful but that the details matter. "The question is what triggers a server request and whether users can see when that happens," one researcher said.

Competitors have shipped comparable features over the past two years, and analysts framed the announcement as Apple catching up rather than leading. The company's executives disputed that characterisation.

Some features will be limited by device generation, and several will launch in a small number of languages before expanding.

The update will be free for supported devices.`,
    analysis: {
      sentimentScore: 0.34,
      sentimentLabel: "positive",
      biasLabel: "mixed",
      leftPercentage: 15,
      centerPercentage: 40,
      rightPercentage: 45,
      confidence: 0.54,
      summary: `Apple announced AI features across its phone, tablet and desktop operating systems, shipping in a software update later this year.

The features include on-device summarisation, a rewritten search experience, and developer access to the underlying models.

The company says most requests run locally, with larger ones routed to servers it describes as privacy-preserving.

Privacy researchers call the local-first design meaningful but want clarity on what triggers a server request and whether users are told.

Analysts framed the announcement as catching up with competitors, a characterisation the company's executives disputed.`,
      framingNotes:
        "Company claims about privacy are attributed rather than repeated as fact, and the analyst framing of the launch as catch-up is placed alongside the company's rebuttal.",
      loadedTerms: ["privacy-preserving", "catching up"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "2025-hottest-years",
    title:
      "2025 on Track to Be Among Top 3 Hottest Years, EU Climate Service Says",
    url: "https://www.bbc.com/news/climate",
    imageUrl: image("skew-climate"),
    publishedAt: "2026-05-31T22:10:00Z",
    analyzedAt: "2026-05-31T22:44:00Z",
    source: { id: "bbc-news", name: "BBC News" },
    rawText: `The European Union's climate monitoring service says last year is on track to rank among the three warmest years since records began, based on data through the end of the reporting period.

The service reported that global average surface temperature remained well above the twentieth-century baseline for every month of the year, with ocean heat content at or near record levels.

Scientists said the ranking itself matters less than the trend. "Any individual year moves around with natural variability," one climatologist said. "The direction over decades does not."

The report notes regional differences: parts of the northern hemisphere recorded their warmest year outright, while some southern regions were closer to average.

Governments are due to submit updated emissions targets under existing international commitments, and analysts expect the report to feature in those negotiations.

The full dataset is published openly and updated monthly.`,
    analysis: {
      sentimentScore: -0.44,
      sentimentLabel: "negative",
      biasLabel: "unclear",
      leftPercentage: 33,
      centerPercentage: 34,
      rightPercentage: 33,
      confidence: 0.38,
      summary: `The EU's climate monitoring service says the year is on track to rank among the three warmest since records began.

Global average surface temperature stayed well above the twentieth-century baseline every month, with ocean heat content at or near record levels.

Scientists stress the annual ranking matters less than the decades-long trend, which natural variability does not explain.

The report notes regional differences, with parts of the northern hemisphere recording their warmest year outright.

Analysts expect the findings to feature in upcoming negotiations over updated national emissions targets.`,
      framingNotes:
        "Straight reporting of an official dataset with scientist commentary and no political reaction quoted, so there is little framing signal either way. Confidence is correspondingly low.",
      loadedTerms: [],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "fed-holds-rates-steady",
    title:
      "Fed Holds Rates Steady, Signals Caution on Inflation and Growth Outlook",
    url: "https://www.cnbc.com/economy/",
    imageUrl: image("skew-fed"),
    publishedAt: "2026-05-31T20:25:00Z",
    analyzedAt: "2026-05-31T20:58:00Z",
    source: { id: "cnbc", name: "CNBC" },
    rawText: `The Federal Reserve left its benchmark interest rate unchanged and signalled that it is in no hurry to cut, citing inflation that remains above target and a labour market that has cooled without breaking.

In its statement, the committee repeated that it needs greater confidence that inflation is moving sustainably toward two percent before easing policy. The vote was unanimous.

At the press conference, the chair declined to endorse market expectations for cuts later in the year. "We are not on a preset course," he said, adding that the committee would respond to the data rather than a calendar.

Equity markets ended little changed. Short-term yields rose modestly as traders trimmed the odds of an early cut.

Economists were divided on the path ahead. Some argued that keeping rates high risks a sharper slowdown in employment; others said easing too early would leave the inflation job unfinished.

The next policy meeting is scheduled for later this quarter.`,
    analysis: {
      sentimentScore: -0.05,
      sentimentLabel: "neutral",
      biasLabel: "center",
      leftPercentage: 30,
      centerPercentage: 45,
      rightPercentage: 25,
      confidence: 0.83,
      summary: `The Federal Reserve held its benchmark rate unchanged and signalled no hurry to cut, citing above-target inflation and a cooling labour market.

The committee repeated that it needs greater confidence inflation is moving sustainably to two percent before easing; the vote was unanimous.

The chair declined to endorse market expectations for cuts later in the year, saying policy is not on a preset course.

Equity markets ended little changed while short-term yields rose as traders trimmed the odds of an early cut.

Economists remain divided between the risk of a sharper employment slowdown and the risk of easing before inflation is contained.`,
      framingNotes:
        "Policy reporting anchored to the statement and press conference, with the two economist positions given comparable space and no editorial verdict on which risk dominates.",
      loadedTerms: ["preset course", "inflation job unfinished"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "real-madrid-champions-league",
    title: "Real Madrid Win Champions League After Comeback Victory in Final",
    url: "https://www.foxnews.com/sports",
    imageUrl: image("skew-madrid"),
    publishedAt: "2026-05-31T19:00:00Z",
    analyzedAt: "2026-05-31T19:33:00Z",
    source: { id: "fox-news", name: "Fox News" },
    rawText: `Real Madrid came from a goal down to win the Champions League final, adding another European title to the club's record haul.

The opposition led at the interval after a first half in which Madrid struggled to keep the ball. The equaliser arrived shortly after the restart from a set piece, and the winner followed with under fifteen minutes remaining.

"We were second best for forty-five minutes and we know it," the Madrid manager said afterwards. "Then we remembered who we are."

The losing side dominated possession across the match but converted little of it, a pattern their coach acknowledged in his post-match remarks.

Madrid's captain, playing what he has indicated will be one of his final seasons at the club, was named man of the match.

The celebration is scheduled for the city centre on Monday.`,
    analysis: {
      sentimentScore: 0.74,
      sentimentLabel: "positive",
      biasLabel: "right",
      leftPercentage: 10,
      centerPercentage: 20,
      rightPercentage: 70,
      confidence: 0.49,
      summary: `Real Madrid came from a goal down to win the Champions League final, adding to the club's record European haul.

The opposition led at half-time after a first half in which Madrid struggled to retain possession.

Madrid equalised from a set piece shortly after the restart and scored the winner inside the final fifteen minutes.

The losing side dominated possession but converted little of it, a pattern their coach acknowledged afterwards.

Madrid's captain, in what he has indicated is one of his final seasons, was named man of the match.`,
      framingNotes:
        "Sports reporting with no political content; the framing estimate is driven by celebratory tone and the winning side's quotes rather than by any political leaning. Confidence is low and the label should not be read as political.",
      loadedTerms: ["second best", "remembered who we are"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
  {
    id: "western-canada-wildfires",
    title: "Wildfires Force Thousands to Evacuate Across Western Canada",
    url: "https://www.cbc.ca/news/canada",
    imageUrl: image("skew-wildfires"),
    publishedAt: "2026-05-31T17:35:00Z",
    analyzedAt: "2026-05-31T18:09:00Z",
    source: { id: "cbc-news", name: "CBC News" },
    rawText: `Thousands of residents across western Canada have been ordered to leave their homes as wildfires spread rapidly in hot, dry and windy conditions.

Provincial officials said several communities are under evacuation order and others are on alert, meaning residents should be ready to leave with little notice. Reception centres have opened in nearby cities.

Fire crews have been supplemented by personnel from other provinces, and additional aircraft have been assigned to the largest fires. Officials cautioned that wind is limiting when aircraft can operate safely.

Smoke has degraded air quality across a wide area, and health authorities advised vulnerable residents to remain indoors where possible.

Officials said the season began earlier than usual following a dry winter, with soil moisture well below normal in several regions.

Highway closures remain in effect on some routes, and residents were urged to follow official channels rather than social media reports.`,
    analysis: {
      sentimentScore: -0.61,
      sentimentLabel: "negative",
      biasLabel: "right",
      leftPercentage: 27,
      centerPercentage: 33,
      rightPercentage: 40,
      confidence: 0.57,
      summary: `Thousands of residents across western Canada have been ordered to evacuate as wildfires spread in hot, dry and windy conditions.

Several communities are under evacuation order and others on alert, with reception centres open in nearby cities.

Fire crews have been reinforced from other provinces and additional aircraft assigned, though wind limits safe flying time.

Smoke has degraded air quality over a wide area, and health authorities advised vulnerable residents to stay indoors.

Officials say the season started earlier than usual after a dry winter left soil moisture well below normal.`,
      framingNotes:
        "Operational disaster reporting sourced almost entirely to provincial officials and health authorities. The dry-winter context is stated without attributing cause, which keeps the piece close to neutral.",
      loadedTerms: ["spread rapidly", "little notice"],
      disclaimer: DISCLAIMER,
      model: MODEL,
    },
  },
];
