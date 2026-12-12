/** Original exercises for pacing. No College Board scale or IELTS band inference. */
export type Item = { passage: string; ask: string; options: string[]; correct: number };
function question(passage: string, ask: string, right: string, distractors: string[], n: number): Item {
  const options = [...new Set(distractors.filter((x) => x !== right))].slice(0, 3);
  const correct = ((n + 7) * 31 + Math.floor(n / 3)) % (options.length + 1);
  options.splice(correct, 0, right);
  return { passage, ask, options, correct };
}
const listening = [
  [
    "Welcome to the ceramics workshop. We planned to meet on Tuesday, but we now start on Thursday at nine. Bring an apron. You'll find us in the courtyard.",
    "ceramics",
    "Thursday",
    "an apron",
    "courtyard",
  ],
  [
    "For the astronomy club, meet on Monday in the library instead of the hall. Bring a notebook. We supply the telescope.",
    "astronomy",
    "Monday",
    "a notebook",
    "library",
  ],
  [
    "Our photography walk begins at the harbour on Saturday. The recent rain means you'll need a jacket. You can borrow cameras at the desk.",
    "photography",
    "Saturday",
    "a jacket",
    "harbour",
  ],
  [
    "The cycling class on Sunday is fully booked. The new session is on Wednesday. Report to the stadium with a helmet.",
    "cycling",
    "Wednesday",
    "a helmet",
    "stadium",
  ],
  [
    "For drama auditions come to the theatre. Friday's session is for staff, so students should come on Sunday. A script is required.",
    "drama",
    "Sunday",
    "a script",
    "theatre",
  ],
  [
    "For Friday's field trip in biology, pack a towel. We will leave from the greenhouse rather than the main entrance.",
    "biology",
    "Friday",
    "a towel",
    "greenhouse",
  ],
  [
    "Registration for Tuesday's coding clinic has closed. On the day, meet in the cafeteria with a laptop, not a tablet.",
    "coding",
    "Tuesday",
    "a laptop",
    "cafeteria",
  ],
  [
    "The music group moved its rehearsal from Saturday to Monday. Meet at the studio. Please bring a pencil for marking the score.",
    "music",
    "Monday",
    "a pencil",
    "studio",
  ],
  [
    "On Sunday, those on the architecture tour should gather at the museum and carry a sketchbook. The gallery is closed.",
    "architecture",
    "Sunday",
    "a sketchbook",
    "museum",
  ],
  [
    "Please collect your passes for Thursday's sailing course in advance. The meeting point is the pier. Remember to bring a hat.",
    "sailing",
    "Thursday",
    "a hat",
    "pier",
  ],
];
const reading = [
  [
    "A team studying urban heat placed sensors on eleven roofs. At noon, planted roofs were cooler than bare ones. Buildings differed in height, so the results alone could not establish a cause. The team plans to compare identical buildings next.",
    "urban heat",
    "eleven",
    "noon",
    "building height",
    "identical buildings",
  ],
  [
    "Researchers measuring river clarity chose twelve sites. At dawn, visibility increased near reed beds. The depth varied between locations. A second trial will compare sites of equal depth before conclusions are drawn.",
    "river clarity",
    "twelve",
    "dawn",
    "water depth",
    "sites of equal depth",
  ],
  [
    "A pilot on library use covered eight campuses. The busiest period was late afternoon. Different opening hours could explain the pattern, so the next study will examine a common timetable.",
    "library use",
    "eight",
    "late afternoon",
    "opening hours",
    "a common timetable",
  ],
  [
    "Six farms kept records of insect activity. More beetles appeared at sunset on organic plots, but differences in crop variety made the comparison uncertain. Next season, the farms will trial a single crop.",
    "insect activity",
    "six",
    "sunset",
    "crop variety",
    "a single crop",
  ],
  [
    "A bus operator monitored nine routes to investigate journey times. Delays peaked in the early evening. Road closures varied throughout the trial, prompting plans to sample only days with all roads open.",
    "journey times",
    "nine",
    "early evening",
    "road closures",
    "days with all roads open",
  ],
  [
    "In a sound survey, ten parks were visited. Noise was lowest at midnight. Wind speed may have distorted readings and the group wants to test on calm nights.",
    "noise",
    "ten",
    "midnight",
    "wind speed",
    "calm nights",
  ],
  [
    "Fourteen classes took part in a study of memory. Scores were highest in the late morning. The classes took tests of unequal difficulty. Researchers will repeat the experiment with a standard test.",
    "memory",
    "fourteen",
    "late morning",
    "test difficulty",
    "a standard test",
  ],
  [
    "A project tracking electricity use involved seven offices. Consumption rose at lunchtime. Staffing levels differed between offices. Analysts will next compare teams of equal size.",
    "electricity use",
    "seven",
    "lunchtime",
    "staffing levels",
    "teams of equal size",
  ],
];
function language(list: string[][], prompts: string[]) {
  return list.flatMap(([passage, ...answers], i) =>
    answers.map((a, j) =>
      question(
        passage,
        prompts[j],
        a,
        [1, 3, 5, 7].map((k) => list[(i + k) % list.length][j + 1]),
        i * 7 + j,
      ),
    ),
  );
}
const verbal = [
  [
    "The original plan required a year. The revised plan takes just four months.",
    "The revision ___ the schedule.",
    "shortened",
    "extended",
    "preserved",
    "ignored",
  ],
  [
    "The committee reported preliminary results and warned that further trials were necessary.",
    "The findings were ___.",
    "tentative",
    "definitive",
    "fabricated",
    "unrelated",
  ],
  [
    "Many specimens had faded. A few still displayed vivid colours.",
    "Which transition best links the second statement to the first?",
    "However,",
    "Therefore,",
    "For example,",
    "Similarly,",
  ],
  [
    "The first field survey found no nests. The second identified three.",
    "Which claim is best supported?",
    "The second survey recorded more nests.",
    "No nests existed before the first survey.",
    "All nests were new.",
    "Both surveys used the same method.",
  ],
  [
    "The design uses fewer components, reducing production costs.",
    "Which word best describes the effect on costs?",
    "reduction",
    "surge",
    "stability",
    "duplication",
  ],
  [
    "Readers requested longer hours. The library therefore began closing later.",
    "Why did the schedule change?",
    "To respond to demand",
    "To cut staffing costs",
    "To test a theory",
    "To avoid repairs",
  ],
  [
    "Some residents opposed the plan because of its price. Even so, most voted in favour.",
    "The passage primarily describes ___.",
    "approval despite a concern",
    "unanimous agreement",
    "a failed proposal",
    "a postponed vote",
  ],
  [
    "Only participants who volunteered were surveyed.",
    "Which limitation follows?",
    "Volunteers may differ from others.",
    "Nobody completed the survey.",
    "Everyone was surveyed.",
    "The results must be false.",
  ],
  [
    "Shorter flights used less fuel per trip but more per kilometre.",
    "Which detail qualifies the fuel savings?",
    "How distance is counted",
    "The type of passenger",
    "The age of the airport",
    "The year of travel",
  ],
];
const transitions = [
  [
    "The bridge was closed. ___ the buses took a longer route.",
    "Therefore,",
    "Similarly,",
    "In contrast,",
    "For example,",
  ],
  [
    "The valley receives little rain. ___ it supports dozens of wildflowers.",
    "Nevertheless,",
    "Hence,",
    "For instance,",
    "Equally,",
  ],
  [
    "Several animals store food. ___ jays hide acorns.",
    "For example,",
    "Conversely,",
    "Despite this,",
    "Otherwise,",
  ],
  ["Lena numbered the samples. ___ she sealed them in envelopes.", "Next,", "By contrast,", "Even so,", "Instead,"],
  [
    "The park offers free lectures. ___ it hosts weekend classes.",
    "Additionally,",
    "In spite of this,",
    "Conversely,",
    "Instead,",
  ],
  [
    "The older engine burns fuel. ___ the newer one uses electricity.",
    "In contrast,",
    "As a result,",
    "In other words,",
    "Similarly,",
  ],
  [
    "Many insects are nocturnal. ___ they are active at night.",
    "In other words,",
    "Nonetheless,",
    "Meanwhile,",
    "Instead,",
  ],
  [
    "Reserve a seat today. ___ you may have to stand.",
    "Otherwise,",
    "Similarly,",
    "As an illustration,",
    "Additionally,",
  ],
  [
    "The first village relies on rainwater. ___ the second collects rain from rooftops.",
    "Likewise,",
    "Rather,",
    "As a consequence,",
    "In contrast,",
  ],
];
const inference = [
  [
    "A lake is shrinking, yet its salt content by mass remains stable. No salt is extracted.",
    "What happens to the salt concentration?",
    "It rises.",
    "It falls.",
    "It stays constant.",
    "It must reach zero.",
  ],
  [
    "Tara expected the archive to settle a debate. Instead, two letters bore the same date and told incompatible stories.",
    "What changes for Tara?",
    "Uncertainty persists.",
    "She confirms both accounts.",
    "The letters resolve the dispute.",
    "She revises the dates.",
  ],
  [
    "In one valley, nesting began earlier after streetlights were installed. A neighbouring unlit valley experienced the same shift.",
    "What does the second observation do?",
    "Weakens the case for lighting as the only cause.",
    "Proves lights have no effect.",
    "Proves lights are necessary.",
    "Invalidates the dates.",
  ],
  [
    "The poet calls the village clock a patient witness to a century of departures.",
    "What device gives the clock a human role?",
    "Personification",
    "Rhyme",
    "Onomatopoeia",
    "Alliteration",
  ],
  [
    "Two editions share a rare printing error. A historian suggests that one was copied from the other.",
    "Which observation would offer a different explanation?",
    "An earlier manuscript contains the same error.",
    "The bindings use different colours.",
    "The later edition has an index.",
    "Both copies are in a library.",
  ],
  [
    "A smaller engine needs less fuel per hour but takes twice as long. Its hourly fuel use is 60% of the original.",
    "For the same task it uses",
    "20% more fuel.",
    "40% less fuel.",
    "20% less fuel.",
    "the same fuel.",
  ],
  [
    "A trial measured memory immediately after practice. The author claims the benefits last for years.",
    "What evidence is absent?",
    "Long-term follow-up",
    "An immediate score",
    "A description of practice",
    "A claim about duration",
  ],
  [
    "The essay begins with a single tenant's experience and then examines national housing data.",
    "How is the discussion organized?",
    "A case introduces a broader pattern.",
    "Two opinions are reconciled.",
    "A theory is abandoned.",
    "A conclusion precedes a definition.",
  ],
  [
    "An editor cut every reference to a city's name yet preserved its street layout and landmarks.",
    "What can be inferred?",
    "Some readers could identify the city.",
    "The city is necessarily fictional.",
    "The setting was removed.",
    "All names were kept.",
  ],
];
function satVerbal(hard: boolean, second: boolean) {
  const topics = [
    "paintings",
    "fossils",
    "turbines",
    "letters",
    "notebooks",
    "maps",
    "sculptures",
    "photographs",
    "models",
  ];
  return Array.from({ length: 27 }, (_, i) => {
    const j = i % 9,
      topic = topics[j],
      n = (second ? 27 : 0) + i;
    if (!second && i < 9) {
      const [p, q, a, ...d] = verbal[j];
      return question(p, q, a, d, n);
    }
    if (i < 9)
      return question(
        "Before the revision, " +
          (20 + j) +
          " of 100 " +
          topic +
          " were on display. Afterward, " +
          (29 + j * 2) +
          " were shown.",
        hard ? "Which accurately states the increase in percentage points?" : "How many are now displayed?",
        String(hard ? 9 + j : 29 + 2 * j),
        [20 + j, 30 + j * 2, 8 + j, 10 + j].map(String),
        n,
      );
    if (i < 18) {
      const plural = (j % 2 === 0) !== second;
      const subject = second
        ? hard
          ? plural
            ? "The researchers, each with a collection of " + topic + ","
            : "The collection of " + topic
          : plural
            ? "These " + topic
            : "One of the " + topic
        : plural
          ? "Several of the " + topic
          : "Each of the " + topic;
      return question(
        subject + " ___ now available for study.",
        "Which choice conforms to Standard English?",
        plural ? "are" : "is",
        [plural ? "is" : "are", "being", "to be"],
        n,
      );
    }
    if (second) {
      const [passage, ask, right, ...wrong] = inference[j];
      return question(passage, ask, right, wrong, n);
    }
    const [passage, right, ...wrong] = transitions[j];
    return question(passage, "Which transition best fits the passage?", right, wrong, n);
  });
}
function math(second: boolean, hard: boolean) {
  return Array.from({ length: 22 }, (_, i) => {
    const n = i + (second ? 22 : 0),
      x = n + 3,
      a = 2 + (n % 6),
      b = 3 + (n % 7);
    const [ask, value]: [string, number] = (
      hard
        ? ([
            ["If (x − " + x + ")(x + " + b + ") = 0, what is the positive root?", x],
            ["If x+y=" + (x + b) + " and x−y=" + (x - b) + ", find xy.", x * b],
            ["A right triangle has legs " + 3 * a + " and " + 4 * a + ". Find the hypotenuse.", 5 * a],
            ["For f(x)=" + a + "x² − " + b + ", find f(" + x + ").", a * x * x - b],
            ["A rectangle has perimeter " + 2 * (x + b) + " and width " + b + ". What is its area?", x * b],
          ] as [string, number][])
        : ([
            ["Solve " + a + "x + " + b + " = " + (a * x + b) + ".", x],
            ["Find the mean of " + (x - b) + ", " + x + " and " + (x + b) + ".", x],
            ["What is " + a * 10 + "% of " + x * 10 + "?", a * x],
            ["Find the slope between (0, " + b + ") and (" + a + ", " + (a * x + b) + ").", x],
            ["A square has side length " + x + ". Find its area.", x * x],
          ] as [string, number][])
    )[i % 5];
    return question("", ask, String(value), [value - a, value + b, value + a + b].map(String), n);
  });
}
export const writingTasks = [
  "Summarise this table of fictional student travel choices (percent). Compare key features in at least 150 words. 2015 / 2025: Bus 55 / 35, Walk 25 / 30, Cycle 10 / 25, Car 10 / 10.",
  "Some people think all university courses should include community service. To what extent do you agree or disagree? Discuss with examples in at least 250 words.",
];
export const interview = [
  "Part 1 · Where do you study? What is your favourite part of the day? How do you learn new skills?",
  "Part 2 · Take a minute to plan. Describe a difficult decision, the alternatives, who helped, and how you felt. Speak for up to two minutes.",
  "Part 3 · How should schools teach decision-making? How does technology affect our choices? When is collective responsibility important?",
];
export const stages = {
  IELTS: [
    ["Listening", 30],
    ["Reading", 60],
    ["Writing", 60],
    ["Speaking", 14],
  ],
  SAT: [
    ["Reading & Writing 1", 32],
    ["Reading & Writing 2", 32],
    ["Break", 10],
    ["Math 1", 35],
    ["Math 2", 35],
  ],
} as const;
export function items(kind: keyof typeof stages, index: number, hard: boolean) {
  if (kind === "SAT") return index === 2 ? [] : index < 2 ? satVerbal(hard, index === 1) : math(index === 4, hard);
  return index === 0
    ? language(listening, [
        "What is the activity?",
        "Which day should the student attend?",
        "What should they bring?",
        "Where should they meet?",
      ])
    : index === 1
      ? language(reading, [
          "What was studied?",
          "How many groups or locations were included?",
          "Which time is highlighted?",
          "What complicates the interpretation?",
          "What will the follow-up use?",
        ])
      : [];
}
