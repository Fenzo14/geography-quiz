import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  SafeAreaView,
  ScrollView,
  TextInput,
  Image,
  ImageBackground,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { countries } from './countries';

const PROGRESS_KEY = 'capitalQuestProgressV1';
const SETTINGS_KEY = 'capitalQuestSettingsV1';
const STARTING_LIVES = 3;
const QUESTION_TIME = 15;

const continents = [
  'All World',
  'Europe',
  'Asia',
  'Africa',
  'North America',
  'South America',
  'Oceania',
];

const difficulties = [
  {
    id: 'easy',
    title: 'Easy',
    description: '4 choices from around the world',
  },
  {
    id: 'medium',
    title: 'Medium',
    description: '4 choices from the same region',
  },
  {
    id: 'hard',
    title: 'Hard',
    description: 'Type the capital yourself',
  },
  {
    id: 'master',
    title: 'Master',
    description: 'Identify the capital from the country flag',
  },
  {
    id: 'flags',
    title: 'Flag Challenge',
    description: 'Identify the country from its flag',
  },
  {
    id: 'reverse',
    title: 'Capital Challenge',
    description: 'Identify the country from its capital',
  },
];

const quizLengths = [
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 'all', label: 'All' },
];

const emptyProgress = {
  totalAnswered: 0,
  totalCorrect: 0,
  quizzesCompleted: 0,
  allTimeBestStreak: 0,
  countryStats: {},
  flagStats: {},
  reverseStats: {},
  masterStats: {},
};

function shuffle(items) {
  const array = [...items];

  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }

  return array;
}

function normalizeAnswer(value) {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,'’\-]/g, '')
    .replace(/\s+/g, ' ');
}

function getAvailableCountries(continent) {
  if (continent === 'All World') {
    return countries;
  }

  return countries.filter((item) => item.continent === continent);
}

function getMasteryLevel(stats) {
  const correct = stats?.correct || 0;
  const wrong = stats?.wrong || 0;
  const attempts = correct + wrong;

  if (attempts === 0) {
    return 'Not studied';
  }

  const accuracy = correct / attempts;

  if (attempts >= 3 && accuracy >= 0.8) {
    return 'Mastered';
  }

  if (accuracy < 0.5) {
    return 'Needs practice';
  }

  return 'Learning';
}

function masterySymbol(level) {
  if (level === 'Mastered') return '★★★';
  if (level === 'Learning') return '★★';
  if (level === 'Needs practice') return '★';
  return '○';
}

function makeQuestionsFromPool(availableCountries, difficulty, length) {
  const numberOfQuestions =
    length === 'all'
      ? availableCountries.length
      : Math.min(length, availableCountries.length);

  const selectedCountries = shuffle(availableCountries).slice(
    0,
    numberOfQuestions
  );

  return selectedCountries.map((item) => {
    if (difficulty === 'hard') {
      return {
        ...item,
        answers: [],
      };
    }

    if (
      difficulty === 'flags' ||
      difficulty === 'reverse'
    ) {
      const wrongCountries = shuffle(
        countries.filter(
          (country) =>
            country.continent === item.continent &&
            country.country !== item.country
        )
      )
        .slice(0, 3)
        .map((country) => country.country);

      return {
        ...item,
        answers: shuffle([item.country, ...wrongCountries]),
      };
    }

    if (difficulty === 'master') {
      const wrongCapitals = shuffle(
        countries.filter(
          (country) =>
            country.continent === item.continent &&
            country.capital !== item.capital
        )
      )
        .slice(0, 3)
        .map((country) => country.capital);

      return {
        ...item,
        answers: shuffle([item.capital, ...wrongCapitals]),
      };
    }

    const wrongPool =
      difficulty === 'medium'
        ? countries.filter(
            (country) =>
              country.continent === item.continent &&
              country.capital !== item.capital
          )
        : countries.filter(
            (country) => country.capital !== item.capital
          );

    const wrongAnswers = shuffle(wrongPool)
      .slice(0, 3)
      .map((country) => country.capital);

    return {
      ...item,
      answers: shuffle([item.capital, ...wrongAnswers]),
    };
  });
}

function makeQuestions(continent, difficulty, length) {
  return makeQuestionsFromPool(
    getAvailableCountries(continent),
    difficulty,
    length
  );
}

function ScreenBackground({ children }) {
  return (
    <ImageBackground
      source={require('./assets/world-map.png')}
      style={styles.backgroundImage}
      resizeMode="cover"
    >
      <View style={styles.backgroundOverlay}>
        {children}
      </View>
    </ImageBackground>
  );
}

export default function App() {
  const [screen, setScreen] = useState('home');

  const [selectedContinent, setSelectedContinent] =
    useState('All World');
  const [difficulty, setDifficulty] = useState('easy');
  const [quizLength, setQuizLength] = useState(10);
  const [quizMode, setQuizMode] = useState('standard');

  const [quizQuestions, setQuizQuestions] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(0);

  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [hardInput, setHardInput] = useState('');

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(STARTING_LIVES);
  const [streak, setStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME);
  const [bestQuizStreak, setBestQuizStreak] = useState(0);

  const [wrongAnswers, setWrongAnswers] = useState([]);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [quizRecorded, setQuizRecorded] = useState(false);

  const [progress, setProgress] = useState(emptyProgress);
  const [storageReady, setStorageReady] = useState(false);

  const regionCount = getAvailableCountries(selectedContinent).length;

  useEffect(() => {
    async function loadSavedData() {
      try {
        const [savedProgress, savedSettings] = await Promise.all([
          AsyncStorage.getItem(PROGRESS_KEY),
          AsyncStorage.getItem(SETTINGS_KEY),
        ]);

        if (savedProgress) {
          setProgress({
            ...emptyProgress,
            ...JSON.parse(savedProgress),
          });
        }

        if (savedSettings) {
          const settings = JSON.parse(savedSettings);

          if (settings.selectedContinent) {
            setSelectedContinent(settings.selectedContinent);
          }

          if (settings.difficulty) {
            setDifficulty(settings.difficulty);
          }

          if (
            settings.quizLength === 10 ||
            settings.quizLength === 20 ||
            settings.quizLength === 'all'
          ) {
            setQuizLength(settings.quizLength);
          }
        }
      } catch (error) {
        console.log('Could not load saved progress:', error);
      } finally {
        setStorageReady(true);
      }
    }

    loadSavedData();
  }, []);

  useEffect(() => {
    if (!storageReady) return;

    AsyncStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify(progress)
    ).catch((error) => {
      console.log('Could not save progress:', error);
    });
  }, [progress, storageReady]);

  useEffect(() => {
    if (!storageReady) return;

    AsyncStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        selectedContinent,
        difficulty,
        quizLength,
      })
    ).catch((error) => {
      console.log('Could not save settings:', error);
    });
  }, [
    selectedContinent,
    difficulty,
    quizLength,
    storageReady,
  ]);

  useEffect(() => {
    if (
      screen !== 'quiz' ||
      selectedAnswer !== null ||
      gameOver ||
      quizQuestions.length === 0
    ) {
      return;
    }

    if (timeLeft <= 0) {
      handleTimeOut();
      return;
    }

    const timer = setTimeout(() => {
      setTimeLeft((oldTime) => oldTime - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [
    timeLeft,
    screen,
    selectedAnswer,
    gameOver,
    currentQuestion,
    quizQuestions.length,
  ]);

  function handleTimeOut() {
    if (selectedAnswer !== null || gameOver) return;

    const question = quizQuestions[currentQuestion];
    if (!question) return;

    registerAnswer(question, 'Time expired', false);
    advanceAutomatically(false);
  }

  function lengthAvailable(value) {
    if (value === 'all') return true;
    return value <= regionCount;
  }

  function selectContinent(continent) {
    setSelectedContinent(continent);

    const count = getAvailableCountries(continent).length;

    if (quizLength !== 'all' && quizLength > count) {
      setQuizLength('all');
    }
  }

  function resetQuizState() {
    setCurrentQuestion(0);
    setSelectedAnswer(null);
    setHardInput('');
    setScore(0);
    setLives(STARTING_LIVES);
    setStreak(0);
    setTimeLeft(QUESTION_TIME);
    setBestQuizStreak(0);
    setWrongAnswers([]);
    setAnsweredCount(0);
    setGameOver(false);
    setQuizRecorded(false);
  }

  function startQuiz() {
    const questions = makeQuestions(
      selectedContinent,
      difficulty,
      quizLength
    );

    setQuizMode('standard');
    setQuizQuestions(questions);
    resetQuizState();
    setScreen('quiz');
  }

  function startWeakQuiz() {
    const selectedStats =
      difficulty === 'flags'
        ? progress.flagStats
        : difficulty === 'reverse'
        ? progress.reverseStats
        : difficulty === 'master'
        ? progress.masterStats
        : progress.countryStats;

    const weakPool = countries
      .filter((country) => {
        const stats = selectedStats[country.country];

        return (
          stats &&
          stats.wrong > 0 &&
          getMasteryLevel(stats) !== 'Mastered'
        );
      })
      .sort((a, b) => {
        const aStats = selectedStats[a.country];
        const bStats = selectedStats[b.country];

        const aAttempts = aStats.correct + aStats.wrong;
        const bAttempts = bStats.correct + bStats.wrong;

        const aAccuracy =
          aAttempts > 0 ? aStats.correct / aAttempts : 1;
        const bAccuracy =
          bAttempts > 0 ? bStats.correct / bAttempts : 1;

        if (aAccuracy !== bAccuracy) {
          return aAccuracy - bAccuracy;
        }

        return bStats.wrong - aStats.wrong;
      })
      .slice(0, 10);

    if (weakPool.length === 0) return;

    const questions = makeQuestionsFromPool(
      weakPool,
      difficulty,
      'all'
    );

    setQuizMode('weak');
    setQuizQuestions(questions);
    resetQuizState();
    setScreen('quiz');
  }

  function recordProgress(question, wasCorrect, nextStreak) {
    setProgress((oldProgress) => {
      const statsKey =
        difficulty === 'flags'
          ? 'flagStats'
          : difficulty === 'reverse'
          ? 'reverseStats'
          : difficulty === 'master'
          ? 'masterStats'
          : 'countryStats';

      const currentStats = oldProgress[statsKey] || {};
      const previousCountryStats =
        currentStats[question.country] || {
          correct: 0,
          wrong: 0,
        };

      return {
        ...oldProgress,
        totalAnswered: oldProgress.totalAnswered + 1,
        totalCorrect:
          oldProgress.totalCorrect + (wasCorrect ? 1 : 0),
        allTimeBestStreak: Math.max(
          oldProgress.allTimeBestStreak,
          nextStreak
        ),
        [statsKey]: {
          ...currentStats,
          [question.country]: {
            correct:
              previousCountryStats.correct +
              (wasCorrect ? 1 : 0),
            wrong:
              previousCountryStats.wrong +
              (wasCorrect ? 0 : 1),
          },
        },
      };
    });
  }

  function registerAnswer(question, userAnswer, wasCorrect) {
    setSelectedAnswer(userAnswer);
    setAnsweredCount((oldCount) => oldCount + 1);

    if (wasCorrect) {
      const nextStreak = streak + 1;

      setScore((oldScore) => oldScore + 1);
      setStreak(nextStreak);
      setBestQuizStreak((oldBest) =>
        Math.max(oldBest, nextStreak)
      );

      recordProgress(question, true, nextStreak);
      return;
    }

    const nextLives = Math.max(0, lives - 1);

    setLives(nextLives);
    setStreak(0);

    setWrongAnswers((oldAnswers) => [
      ...oldAnswers,
      {
        country: question.country,
        capital: question.capital,
        flagImage: question.flagImage,
        userAnswer,
        note: question.note || null,
      },
    ]);

    if (nextLives === 0) {
      setGameOver(true);
    }

    recordProgress(question, false, 0);
  }

  function advanceAutomatically(wasCorrect) {
    const willRunOutOfLives =
      !wasCorrect && lives <= 1;

    const isLastQuestion =
      currentQuestion >= quizQuestions.length - 1;

    setTimeout(() => {
      if (willRunOutOfLives || isLastQuestion) {
        finishQuiz();
        return;
      }

      setCurrentQuestion((oldQuestion) => oldQuestion + 1);
      setSelectedAnswer(null);
      setHardInput('');
      setTimeLeft(QUESTION_TIME);
    }, 650);
  }

  function chooseAnswer(answer) {
    if (selectedAnswer !== null) return;

    const question = quizQuestions[currentQuestion];
    const wasCorrect =
      difficulty === 'flags' ||
      difficulty === 'reverse'
        ? answer === question.country
        : answer === question.capital;

    registerAnswer(question, answer, wasCorrect);
    advanceAutomatically(wasCorrect);
  }

  function submitHardAnswer() {
    if (!hardInput.trim() || selectedAnswer !== null) return;

    const question = quizQuestions[currentQuestion];
    const userAnswer = hardInput.trim();

    const wasCorrect =
      normalizeAnswer(userAnswer) ===
      normalizeAnswer(question.capital);

    registerAnswer(question, userAnswer, wasCorrect);
    advanceAutomatically(wasCorrect);
  }

  function finishQuiz() {
    if (!quizRecorded) {
      setProgress((oldProgress) => ({
        ...oldProgress,
        quizzesCompleted: oldProgress.quizzesCompleted + 1,
      }));

      setQuizRecorded(true);
    }

    setScreen('results');
  }

  function nextQuestion() {
    if (
      gameOver ||
      currentQuestion >= quizQuestions.length - 1
    ) {
      finishQuiz();
      return;
    }

    setCurrentQuestion((oldQuestion) => oldQuestion + 1);
    setSelectedAnswer(null);
    setHardInput('');
    setTimeLeft(QUESTION_TIME);
  }

  function goHome() {
    setScreen('home');
    setSelectedAnswer(null);
    setHardInput('');
  }

  function playAgain() {
    if (quizMode === 'weak') {
      startWeakQuiz();
      return;
    }

    const questions = makeQuestions(
      selectedContinent,
      difficulty,
      quizLength
    );

    setQuizMode('standard');
    setQuizQuestions(questions);
    resetQuizState();
    setScreen('quiz');
  }

  function isCorrect(question) {
    if (selectedAnswer === null) return false;

    if (difficulty === 'hard') {
      return (
        normalizeAnswer(selectedAnswer) ===
        normalizeAnswer(question.capital)
      );
    }

    if (
      difficulty === 'flags' ||
      difficulty === 'reverse'
    ) {
      return selectedAnswer === question.country;
    }

    return selectedAnswer === question.capital;
  }

  const lifetimeAccuracy =
    progress.totalAnswered > 0
      ? Math.round(
          (progress.totalCorrect / progress.totalAnswered) * 100
        )
      : 0;

  const activeCountryStats =
    difficulty === 'flags'
      ? progress.flagStats || {}
      : difficulty === 'reverse'
      ? progress.reverseStats || {}
      : difficulty === 'master'
      ? progress.masterStats || {}
      : progress.countryStats || {};

  const countriesPracticed = Object.keys(
    activeCountryStats
  ).length;

  const countryMasteryRows = countries
    .map((country) => {
      const stats = activeCountryStats[country.country] || {
        correct: 0,
        wrong: 0,
      };

      const attempts = stats.correct + stats.wrong;
      const accuracy =
        attempts > 0
          ? Math.round((stats.correct / attempts) * 100)
          : 0;

      return {
        ...country,
        stats,
        attempts,
        accuracy,
        mastery: getMasteryLevel(stats),
      };
    })
    .sort((a, b) => {
      const order = {
        'Needs practice': 0,
        Learning: 1,
        Mastered: 2,
        'Not studied': 3,
      };

      if (order[a.mastery] !== order[b.mastery]) {
        return order[a.mastery] - order[b.mastery];
      }

      return a.country.localeCompare(b.country);
    });

  const masteryCounts = countryMasteryRows.reduce(
    (counts, item) => {
      counts[item.mastery] += 1;
      return counts;
    },
    {
      Mastered: 0,
      Learning: 0,
      'Needs practice': 0,
      'Not studied': 0,
    }
  );

  const weakCountries = countryMasteryRows.filter(
    (item) =>
      item.stats.wrong > 0 &&
      item.mastery !== 'Mastered'
  );

  if (screen === 'home') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.home}>
          <Text style={styles.globe}>🌍</Text>

          <Text style={styles.mainTitle}>Capital Quest</Text>

          <Text style={styles.subtitle}>
            Learn the capitals of the world, one round at a time.
          </Text>

          <Pressable
            style={styles.progressPanel}
            onPress={() => setScreen('progress')}
          >
            <Text style={styles.progressPanelTitle}>
              Your Progress
            </Text>

            <View style={styles.statsGrid}>
              <View style={styles.statCard}>
                <Text style={styles.statNumber}>
                  {progress.totalAnswered}
                </Text>
                <Text style={styles.statLabel}>Answers</Text>
              </View>

              <View style={styles.statCard}>
                <Text style={styles.statNumber}>
                  {lifetimeAccuracy}%
                </Text>
                <Text style={styles.statLabel}>Accuracy</Text>
              </View>

              <View style={styles.statCard}>
                <Text style={styles.statNumber}>
                  {progress.allTimeBestStreak}
                </Text>
                <Text style={styles.statLabel}>Best streak</Text>
              </View>

              <View style={styles.statCard}>
                <Text style={styles.statNumber}>
                  {countriesPracticed}
                </Text>
                <Text style={styles.statLabel}>Countries</Text>
              </View>
            </View>

            <Text style={styles.savedText}>
              {storageReady
                ? 'Progress saves automatically on this device.'
                : 'Loading saved progress...'}
            </Text>
            <Text style={styles.menuLink}>View full progress ›</Text>
          </Pressable>

          <View style={styles.learningActions}>
            <Pressable
              style={styles.masteryButton}
              onPress={() => setScreen('mastery')}
            >
              <Text style={styles.masteryButtonTitle}>
                {difficulty === 'flags'
                  ? 'Flag Mastery'
                  : difficulty === 'reverse'
                  ? 'Capital-to-Country Mastery'
                  : difficulty === 'master'
                  ? 'Master Progress'
                  : 'Capital Mastery'}
              </Text>
              <Text style={styles.masteryButtonSubtitle}>
                {difficulty === 'flags'
                  ? 'See which national flags you recognize'
                  : difficulty === 'reverse'
                  ? 'See which countries you recognize from their capitals'
                  : difficulty === 'master'
                  ? 'See which capitals you can identify from flags'
                  : 'See which capitals you know and what still needs work'}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.weakPracticeButton,
                weakCountries.length === 0 &&
                  styles.disabledFeatureButton,
              ]}
              disabled={weakCountries.length === 0}
              onPress={startWeakQuiz}
            >
              <Text style={styles.weakPracticeTitle}>
                Practice Weak Countries
              </Text>
              <Text style={styles.weakPracticeSubtitle}>
                {weakCountries.length > 0
                  ? `${Math.min(
                      weakCountries.length,
                      10
                    )} weakest countries in the next round`
                  : 'Wrong answers will appear here for focused practice'}
              </Text>
            </Pressable>
          </View>

          <Pressable
            style={styles.startButton}
            onPress={() => setScreen('setup')}
          >
            <Text style={styles.startButtonText}>
              Start Quiz
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (screen === 'progress') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
          <ScrollView contentContainerStyle={styles.progressScreen}>
            <View style={styles.header}>
              <Pressable onPress={() => setScreen('home')}>
                <Text style={styles.backButton}>‹ Home</Text>
              </Pressable>
              <Text style={styles.headerLogo}>Your Progress</Text>
            </View>

            <Text style={styles.progressScreenTitle}>Your Progress</Text>
            <Text style={styles.progressScreenSubtitle}>
              Every answer helps build your geography knowledge.
            </Text>

            <View style={styles.progressPanel}>
              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{progress.totalAnswered}</Text>
                  <Text style={styles.statLabel}>Answers</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{lifetimeAccuracy}%</Text>
                  <Text style={styles.statLabel}>Accuracy</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{progress.allTimeBestStreak}</Text>
                  <Text style={styles.statLabel}>Best streak</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{progress.quizzesCompleted}</Text>
                  <Text style={styles.statLabel}>Quizzes</Text>
                </View>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (screen === 'setup') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
          <ScrollView contentContainerStyle={styles.setupContainer}>
            <View style={styles.header}>
              <Pressable onPress={() => setScreen('home')}>
                <Text style={styles.backButton}>‹ Menu</Text>
              </Pressable>
              <Text style={styles.headerLogo}>Start a Quiz</Text>
            </View>

            <Text style={styles.setupTitle}>Set up your quiz</Text>
            <Text style={styles.setupSubtitle}>
              Choose your challenge, region, and quiz length.
            </Text>

            <Text style={styles.sectionTitle}>Difficulty</Text>
            <View style={styles.difficultyList}>
              {difficulties.map((item) => (
                <Pressable
                  key={item.id}
                  style={[styles.difficultyButton, difficulty === item.id && styles.optionSelected]}
                  onPress={() => setDifficulty(item.id)}
                >
                  <View style={styles.difficultyHeader}>
                    <Text style={[styles.difficultyTitle, difficulty === item.id && styles.optionSelectedText]}>
                      {item.title}
                    </Text>
                    {difficulty === item.id && <Text style={styles.check}>✓</Text>}
                  </View>
                  <Text style={styles.difficultyDescription}>{item.description}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.sectionTitle}>Continent</Text>
            <View style={styles.optionGrid}>
              {continents.map((continent) => (
                <Pressable
                  key={continent}
                  style={[styles.optionButton, selectedContinent === continent && styles.optionSelected]}
                  onPress={() => selectContinent(continent)}
                >
                  <Text style={[styles.optionText, selectedContinent === continent && styles.optionSelectedText]}>
                    {continent}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.sectionTitle}>Number of questions</Text>
            <View style={styles.lengthRow}>
              {quizLengths.map((item) => {
                const available = lengthAvailable(item.value);
                return (
                  <Pressable
                    key={String(item.value)}
                    disabled={!available}
                    style={[styles.lengthButton, quizLength === item.value && styles.optionSelected, !available && styles.disabledOption]}
                    onPress={() => setQuizLength(item.value)}
                  >
                    <Text style={[styles.lengthText, quizLength === item.value && styles.optionSelectedText, !available && styles.disabledText]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.smallInfo}>
              {selectedContinent === 'All World' ? `${regionCount} countries available` : `${regionCount} countries in ${selectedContinent}`}
            </Text>

            <Pressable style={styles.startButton} onPress={startQuiz}>
              <Text style={styles.startButtonText}>Begin Quiz</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (screen === 'quiz') {
    const question = quizQuestions[currentQuestion];
    const answered = selectedAnswer !== null;
    const correct = isCorrect(question);

    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.quizContainer}>
          <View style={styles.header}>
            <Pressable onPress={goHome}>
              <Text style={styles.backButton}>‹ Home</Text>
            </Pressable>

            <Text style={styles.headerLogo}>
              🌍 Capital Quest
            </Text>
          </View>

          <View style={styles.statusRow}>
            <View style={styles.statusPill}>
              <Text style={styles.statusText}>
                {'❤️'.repeat(lives)}
                {'♡'.repeat(STARTING_LIVES - lives)}
              </Text>
            </View>

            <View style={styles.statusPill}>
              <Text style={styles.statusText}>
                🔥 {streak}
              </Text>
            </View>

            <View
              style={[
                styles.statusPill,
                timeLeft <= 5 && styles.timerWarningPill,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  timeLeft <= 5 && styles.timerWarningText,
                ]}
              >
                ⏱ {timeLeft}s
              </Text>
            </View>
          </View>

          <View style={styles.timerTrack}>
            <View
              style={[
                styles.timerFill,
                {
                  width: `${Math.max(
                    0,
                    (timeLeft / QUESTION_TIME) * 100
                  )}%`,
                },
                timeLeft <= 5 && styles.timerFillWarning,
              ]}
            />
          </View>

          <View style={styles.quizInfo}>
            <Text style={styles.progressText}>
              Question {currentQuestion + 1} of{' '}
              {quizQuestions.length}
            </Text>

            <Text style={styles.scoreText}>
              Best streak: {bestQuizStreak}
            </Text>
          </View>

          <View style={styles.progressBackground}>
            <View
              style={[
                styles.progressBar,
                {
                  width: `${
                    ((currentQuestion + 1) /
                      quizQuestions.length) *
                    100
                  }%`,
                },
              ]}
            />
          </View>

          <View style={styles.modeRow}>
            <Text style={styles.modeBadge}>
              {difficulty === 'flags'
                ? 'FLAG'
                : difficulty === 'reverse'
                ? 'CAPITAL → COUNTRY'
                : difficulty === 'master'
                ? 'MASTER'
                : difficulty.toUpperCase()}
            </Text>

            <Text style={styles.modeRegion}>
              {quizMode === 'weak'
                ? 'Weak Countries Practice'
                : selectedContinent}
            </Text>
          </View>

          <View style={styles.questionCard}>
            {difficulty !== 'reverse' && (
              <Image
                source={{ uri: question.flagImage }}
                style={styles.flagImage}
                resizeMode="contain"
              />
            )}

            <Text style={styles.questionLabel}>
              {difficulty === 'flags'
                ? 'FLAG QUIZ'
                : difficulty === 'reverse'
                ? 'CAPITAL CHALLENGE'
                : difficulty === 'master'
                ? 'MASTER'
                : 'CAPITAL QUIZ'}
            </Text>

            <Text style={styles.countryName}>
              {difficulty === 'flags'
                ? 'Which country does this flag belong to?'
                : difficulty === 'reverse'
                ? `Which country has ${question.capital} as its capital?`
                : difficulty === 'master'
                ? 'What is the capital of the country shown by this flag?'
                : `What is the capital of ${question.country}?`}
            </Text>

            {difficulty !== 'hard' ? (
              <View style={styles.answers}>
                {question.answers.map((answer) => {
                  let buttonStyle = styles.answerButton;

                  if (answered) {
                    const correctAnswer =
                      difficulty === 'flags' ||
                      difficulty === 'reverse'
                        ? question.country
                        : question.capital;

                    if (answer === correctAnswer) {
                      buttonStyle = [
                        styles.answerButton,
                        styles.correctButton,
                      ];
                    } else if (answer === selectedAnswer) {
                      buttonStyle = [
                        styles.answerButton,
                        styles.wrongButton,
                      ];
                    }
                  }

                  return (
                    <Pressable
                      key={answer}
                      style={buttonStyle}
                      onPress={() => chooseAnswer(answer)}
                    >
                      <Text style={styles.answerText}>
                        {answer}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={styles.hardArea}>
                <TextInput
                  style={[
                    styles.textInput,
                    answered &&
                      (correct
                        ? styles.correctInput
                        : styles.wrongInput),
                  ]}
                  value={hardInput}
                  editable={!answered}
                  onChangeText={setHardInput}
                  onSubmitEditing={submitHardAnswer}
                  placeholder="Type the capital"
                  autoCapitalize="words"
                  returnKeyType="done"
                />

                {!answered && (
                  <Pressable
                    style={[
                      styles.submitButton,
                      !hardInput.trim() &&
                        styles.disabledButton,
                    ]}
                    disabled={!hardInput.trim()}
                    onPress={submitHardAnswer}
                  >
                    <Text style={styles.submitButtonText}>
                      Check Answer
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {answered && (
              <View style={styles.feedbackArea}>
                <Text
                  style={
                    correct
                      ? styles.correctText
                      : styles.wrongText
                  }
                >
                  {correct
                    ? `✓ Correct! ${streak > 1 ? `🔥 ${streak} streak` : ''}`
                    : selectedAnswer === 'Time expired'
                    ? difficulty === 'flags' ||
                      difficulty === 'reverse'
                      ? `⏱ Time's up! The correct answer is ${question.country}`
                      : `⏱ Time's up! The correct answer is ${question.capital}`
                    : difficulty === 'flags' ||
                      difficulty === 'reverse'
                    ? `✕ The correct answer is ${question.country}`
                    : `✕ The correct answer is ${question.capital}`}
                </Text>

                {!correct && gameOver && (
                  <Text style={styles.gameOverText}>
                    You are out of lives.
                  </Text>
                )}

                {question.note &&
                  difficulty !== 'flags' &&
                  difficulty !== 'reverse' &&
                  difficulty !== 'master' && (
                  <Text style={styles.noteText}>
                    {question.note}
                  </Text>
                )}

                <Text style={styles.autoAdvanceText}>
                  Next question...
                </Text>

              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (screen === 'mastery') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.masteryContainer}>
          <View style={styles.header}>
            <Pressable onPress={() => setScreen('home')}>
              <Text style={styles.backButton}>‹ Home</Text>
            </Pressable>

            <Text style={styles.headerLogo}>
              {difficulty === 'flags'
                ? 'Flag Mastery'
                : difficulty === 'reverse'
                ? 'Capital-to-Country Mastery'
                : difficulty === 'master'
                ? 'Master Progress'
                : 'Capital Mastery'}
            </Text>
          </View>

          <Text style={styles.masteryScreenTitle}>
            {difficulty === 'flags'
              ? 'Your Flag Mastery'
              : difficulty === 'reverse'
              ? 'Your Capital-to-Country Mastery'
              : difficulty === 'master'
              ? 'Your Master Progress'
              : 'Your Capital Mastery'}
          </Text>

          <Text style={styles.masteryScreenSubtitle}>
            {difficulty === 'flags'
              ? 'Flag recognition is tracked separately from capital knowledge. A country needs at least 3 flag attempts and 80% accuracy to be mastered.'
              : difficulty === 'reverse'
              ? 'Recognizing a country from its capital is tracked separately. A country needs at least 3 attempts and 80% accuracy to be mastered.'
              : difficulty === 'master'
              ? 'Master mode tracks how well you can identify capitals from flags. A country needs at least 3 attempts and 80% accuracy to be mastered.'
              : 'Capital knowledge is tracked separately from flag recognition. A country needs at least 3 capital attempts and 80% accuracy to be mastered.'}
          </Text>

          <View style={styles.masterySummary}>
            <View style={styles.masterySummaryCard}>
              <Text style={styles.masterySummaryNumber}>
                {masteryCounts.Mastered}
              </Text>
              <Text style={styles.masterySummaryLabel}>
                ★★★ Mastered
              </Text>
            </View>

            <View style={styles.masterySummaryCard}>
              <Text style={styles.masterySummaryNumber}>
                {masteryCounts.Learning}
              </Text>
              <Text style={styles.masterySummaryLabel}>
                ★★ Learning
              </Text>
            </View>

            <View style={styles.masterySummaryCard}>
              <Text style={styles.masterySummaryNumber}>
                {masteryCounts['Needs practice']}
              </Text>
              <Text style={styles.masterySummaryLabel}>
                ★ Needs practice
              </Text>
            </View>

            <View style={styles.masterySummaryCard}>
              <Text style={styles.masterySummaryNumber}>
                {masteryCounts['Not studied']}
              </Text>
              <Text style={styles.masterySummaryLabel}>
                ○ Not studied
              </Text>
            </View>
          </View>

          {weakCountries.length > 0 && (
            <Pressable
              style={styles.weakPracticeButton}
              onPress={startWeakQuiz}
            >
              <Text style={styles.weakPracticeTitle}>
                Practice Weak Countries
              </Text>
              <Text style={styles.weakPracticeSubtitle}>
                Start a focused quiz with up to 10 countries
                that need the most work
              </Text>
            </Pressable>
          )}

          <Text style={styles.masteryListTitle}>
            All countries
          </Text>

          {countryMasteryRows.map((item) => {
            let badgeStyle = styles.notStudiedBadge;

            if (item.mastery === 'Mastered') {
              badgeStyle = styles.masteredBadge;
            } else if (item.mastery === 'Learning') {
              badgeStyle = styles.learningBadge;
            } else if (item.mastery === 'Needs practice') {
              badgeStyle = styles.needsPracticeBadge;
            }

            return (
              <View
                key={item.country}
                style={styles.masteryCountryCard}
              >
                <Image
                  source={{ uri: item.flagImage }}
                  style={styles.masteryFlag}
                  resizeMode="contain"
                />

                <View style={styles.masteryCountryInfo}>
                  <Text style={styles.masteryCountryName}>
                    {item.country}
                  </Text>

                  <Text style={styles.masteryCountryStats}>
                    {item.attempts > 0
                      ? `${item.stats.correct}/${item.attempts} correct · ${item.accuracy}%`
                      : 'No attempts yet'}
                  </Text>
                </View>

                <View style={[styles.masteryBadge, badgeStyle]}>
                  <Text style={styles.masteryBadgeText}>
                    {masterySymbol(item.mastery)}
                  </Text>
                  <Text style={styles.masteryBadgeLabel}>
                    {item.mastery}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (screen === 'review') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.reviewContainer}>
          <View style={styles.header}>
            <Pressable onPress={() => setScreen('results')}>
              <Text style={styles.backButton}>‹ Results</Text>
            </Pressable>

            <Text style={styles.headerLogo}>
              Review Mistakes
            </Text>
          </View>

          <Text style={styles.reviewTitle}>
            Questions to review
          </Text>

          <Text style={styles.reviewSubtitle}>
            {wrongAnswers.length} incorrect{' '}
            {wrongAnswers.length === 1 ? 'answer' : 'answers'}
          </Text>

          {wrongAnswers.map((item, index) => (
            <View
              key={`${item.country}-${index}`}
              style={styles.reviewCard}
            >
              <View style={styles.reviewCardHeader}>
                <Image
                  source={{ uri: item.flagImage }}
                  style={styles.reviewFlag}
                  resizeMode="contain"
                />

                <View style={styles.reviewCountryArea}>
                  <Text style={styles.reviewCountry}>
                    {difficulty === 'flags'
                      ? 'Flag answer'
                      : difficulty === 'reverse'
                      ? item.capital
                      : difficulty === 'master'
                      ? 'Flag → Capital'
                      : item.country}
                  </Text>
                  <Text style={styles.reviewCapital}>
                    {difficulty === 'flags'
                      ? `Correct country: ${item.country}`
                      : difficulty === 'reverse'
                      ? `Correct country: ${item.country}`
                      : difficulty === 'master'
                      ? `Correct capital: ${item.capital}`
                      : `Capital: ${item.capital}`}
                  </Text>
                </View>
              </View>

              <View style={styles.answerReviewBox}>
                <Text style={styles.answerReviewLabel}>
                  Your answer
                </Text>
                <Text style={styles.userWrongAnswer}>
                  {item.userAnswer}
                </Text>
              </View>

              {item.note && (
                <Text style={styles.reviewNote}>
                  {item.note}
                </Text>
              )}
            </View>
          ))}

          <Pressable
            style={styles.startButton}
            onPress={() => setScreen('results')}
          >
            <Text style={styles.startButtonText}>
              Back to Results
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
      </ScreenBackground>
    );
  }

  const finalPercentage =
    quizQuestions.length > 0
      ? Math.round((score / quizQuestions.length) * 100)
      : 0;

  return (
    <ScreenBackground>
        <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.resultsContainer}
      >
        <Text style={styles.resultGlobe}>
          {gameOver ? '💔' : '🌍'}
        </Text>

        <Text style={styles.resultsTitle}>
          {gameOver ? 'Out of Lives' : 'Quiz Complete!'}
        </Text>

        <Text style={styles.regionText}>
          {quizMode === 'weak'
            ? 'Weak Countries Practice'
            : selectedContinent}{' '}
          ·{' '}
          {difficulty === 'flags'
            ? 'Flag Challenge'
            : difficulty === 'reverse'
            ? 'Capital Challenge'
            : difficulty === 'master'
            ? 'Master'
            : difficulty.charAt(0).toUpperCase() +
              difficulty.slice(1)}
        </Text>

        <Text style={styles.bigScore}>
          {score}/{quizQuestions.length}
        </Text>

        <Text style={styles.percentage}>
          {finalPercentage}%
        </Text>

        <View style={styles.resultsStatsRow}>
          <View style={styles.resultMiniCard}>
            <Text style={styles.resultMiniNumber}>
              {answeredCount}
            </Text>
            <Text style={styles.resultMiniLabel}>Answered</Text>
          </View>

          <View style={styles.resultMiniCard}>
            <Text style={styles.resultMiniNumber}>
              {wrongAnswers.length}
            </Text>
            <Text style={styles.resultMiniLabel}>Mistakes</Text>
          </View>

          <View style={styles.resultMiniCard}>
            <Text style={styles.resultMiniNumber}>
              {bestQuizStreak}
            </Text>
            <Text style={styles.resultMiniLabel}>Best streak</Text>
          </View>
        </View>

        <Text style={styles.resultMessage}>
          {gameOver
            ? difficulty === 'flags'
              ? 'Three mistakes ended this run. The flags have won this round.'
              : difficulty === 'reverse'
              ? 'Three mistakes ended this run. The countries have escaped their capitals for now.'
              : difficulty === 'master'
              ? 'Three mistakes ended this Master run. The flags kept their capitals secret.'
              : 'Three mistakes ended this run. The capitals remain annoyingly undefeated.'
            : finalPercentage === 100
            ? 'Perfect score!'
            : finalPercentage >= 80
            ? 'Excellent geography knowledge.'
            : finalPercentage >= 60
            ? 'Good job. A few capitals still escaped.'
            : finalPercentage >= 40
            ? 'Good start. Another round will help.'
            : 'The atlas would like a rematch.'}
        </Text>

        {wrongAnswers.length > 0 && (
          <Pressable
            style={styles.reviewButton}
            onPress={() => setScreen('review')}
          >
            <Text style={styles.reviewButtonText}>
              Review Wrong Answers ({wrongAnswers.length})
            </Text>
          </Pressable>
        )}

        <Pressable
          style={styles.startButton}
          onPress={playAgain}
        >
          <Text style={styles.startButtonText}>
            Play Again
          </Text>
        </Pressable>

        <Pressable
          style={styles.homeButton}
          onPress={goHome}
        >
          <Text style={styles.homeButtonText}>
            Change Quiz Settings
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
      </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  backgroundImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },

  backgroundOverlay: {
    flex: 1,
    backgroundColor: 'rgba(247, 243, 232, 0.56)',
  },

  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },

  home: {
    padding: 28,
    alignItems: 'center',
    maxWidth: 650,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 50,
  },

  globe: {
    fontSize: 72,
    marginTop: 20,
  },

  mainTitle: {
    fontSize: 38,
    fontWeight: '800',
    color: '#17233C',
    marginTop: 8,
  },

  subtitle: {
    fontSize: 17,
    color: '#718096',
    marginTop: 8,
    marginBottom: 25,
    textAlign: 'center',
  },

  progressPanel: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 10,
  },

  progressPanelTitle: {
    color: '#29364D',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 14,
  },

  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },

  statCard: {
    width: '48%',
    backgroundColor: '#F6F8FC',
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },

  statNumber: {
    color: '#3155CC',
    fontSize: 23,
    fontWeight: '800',
  },

  statLabel: {
    color: '#7A869A',
    fontSize: 12,
    marginTop: 4,
  },

  savedText: {
    color: '#8A94A6',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 3,
  },

  menuLink: {
    color: '#4169E1',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 12,
  },

  progressScreen: {
    padding: 25,
    maxWidth: 650,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 50,
  },

  progressScreenTitle: {
    color: '#17233C',
    fontSize: 30,
    fontWeight: '800',
  },

  progressScreenSubtitle: {
    color: '#748096',
    fontSize: 15,
    marginTop: 7,
    marginBottom: 20,
  },

  setupContainer: {
    padding: 25,
    maxWidth: 650,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 50,
  },

  setupTitle: {
    color: '#17233C',
    fontSize: 30,
    fontWeight: '800',
  },

  setupSubtitle: {
    color: '#748096',
    fontSize: 15,
    marginTop: 7,
    marginBottom: 4,
  },

  learningActions: {
    width: '100%',
    marginTop: 14,
  },

  masteryButton: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#DDE5F2',
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },

  masteryButtonTitle: {
    color: '#243B73',
    fontSize: 17,
    fontWeight: '800',
  },

  masteryButtonSubtitle: {
    color: '#7A869A',
    fontSize: 13,
    marginTop: 4,
  },

  weakPracticeButton: {
    width: '100%',
    backgroundColor: '#FFF4E5',
    borderWidth: 2,
    borderColor: '#F2C879',
    borderRadius: 16,
    padding: 16,
  },

  weakPracticeTitle: {
    color: '#775311',
    fontSize: 17,
    fontWeight: '800',
  },

  weakPracticeSubtitle: {
    color: '#8A6B32',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },

  disabledFeatureButton: {
    opacity: 0.45,
  },

  sectionTitle: {
    width: '100%',
    fontSize: 18,
    fontWeight: '700',
    color: '#29364D',
    marginTop: 18,
    marginBottom: 14,
  },

  optionGrid: {
    width: '100%',
  },

  optionButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#E1E7F0',
    padding: 14,
    borderRadius: 14,
    marginBottom: 9,
  },

  optionSelected: {
    borderColor: '#4169E1',
    backgroundColor: '#EEF2FF',
  },

  optionText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#35425A',
    textAlign: 'center',
  },

  optionSelectedText: {
    color: '#3155CC',
  },

  difficultyList: {
    width: '100%',
  },

  difficultyButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#E1E7F0',
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
  },

  difficultyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  difficultyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#35425A',
  },

  difficultyDescription: {
    fontSize: 14,
    color: '#7A869A',
    marginTop: 5,
  },

  check: {
    color: '#3155CC',
    fontSize: 19,
    fontWeight: '800',
  },

  lengthRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
  },

  lengthButton: {
    width: '31%',
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#E1E7F0',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },

  lengthText: {
    color: '#35425A',
    fontSize: 17,
    fontWeight: '700',
  },

  disabledOption: {
    opacity: 0.35,
  },

  disabledText: {
    color: '#98A2B3',
  },

  smallInfo: {
    alignSelf: 'flex-start',
    marginTop: 10,
    color: '#7A869A',
    fontSize: 13,
  },

  gameRules: {
    width: '100%',
    backgroundColor: '#FFF8E8',
    borderRadius: 13,
    padding: 14,
    marginTop: 20,
  },

  gameRulesTitle: {
    color: '#5F4A18',
    fontWeight: '800',
    fontSize: 14,
  },

  gameRulesText: {
    color: '#7B682F',
    fontSize: 13,
    marginTop: 4,
  },

  startButton: {
    width: '100%',
    backgroundColor: '#4169E1',
    padding: 17,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 26,
  },

  disabledButton: {
    opacity: 0.4,
  },

  startButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 17,
  },

  quizContainer: {
    padding: 25,
    maxWidth: 650,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 50,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 22,
  },

  backButton: {
    color: '#4169E1',
    fontSize: 16,
    fontWeight: '600',
  },

  headerLogo: {
    fontWeight: '700',
    fontSize: 18,
    color: '#17233C',
  },

  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },

  statusPill: {
    width: '31%',
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderRadius: 13,
    alignItems: 'center',
  },

  statusText: {
    color: '#35425A',
    fontWeight: '800',
    fontSize: 14,
  },

  timerTrack: {
    width: '100%',
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 16,
  },

  timerFill: {
    height: 8,
    backgroundColor: '#4169E1',
    borderRadius: 20,
  },

  timerFillWarning: {
    backgroundColor: '#D94A4A',
  },

  timerWarningPill: {
    backgroundColor: '#FFF0F0',
  },

  timerWarningText: {
    color: '#C63D3D',
  },

  quizInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  progressText: {
    color: '#748096',
  },

  scoreText: {
    color: '#4169E1',
    fontWeight: '700',
  },

  progressBackground: {
    height: 8,
    backgroundColor: '#DDE5F2',
    borderRadius: 20,
    marginTop: 10,
    marginBottom: 18,
    overflow: 'hidden',
  },

  progressBar: {
    height: 8,
    backgroundColor: '#4169E1',
  },

  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },

  modeBadge: {
    backgroundColor: '#E8EDFF',
    color: '#3155CC',
    fontWeight: '800',
    fontSize: 11,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    marginRight: 8,
  },

  modeRegion: {
    color: '#748096',
    fontSize: 13,
  },

  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 28,
    alignItems: 'center',
  },

  flagImage: {
    width: 160,
    height: 105,
    marginBottom: 18,
  },

  questionLabel: {
    fontSize: 12,
    letterSpacing: 1.2,
    color: '#8A94A6',
    fontWeight: '700',
  },

  countryName: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '800',
    color: '#17233C',
    marginTop: 10,
    marginBottom: 26,
    textAlign: 'center',
  },

  answers: {
    width: '100%',
  },

  answerButton: {
    padding: 16,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#E1E7F0',
    backgroundColor: '#FFFFFF',
    marginBottom: 12,
  },

  correctButton: {
    borderColor: '#33A56B',
    backgroundColor: '#E4F8ED',
  },

  wrongButton: {
    borderColor: '#E05252',
    backgroundColor: '#FFEBEB',
  },

  answerText: {
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '600',
    color: '#35425A',
  },

  hardArea: {
    width: '100%',
  },

  textInput: {
    width: '100%',
    borderWidth: 2,
    borderColor: '#DDE3ED',
    borderRadius: 13,
    paddingVertical: 15,
    paddingHorizontal: 16,
    fontSize: 17,
    backgroundColor: '#FFFFFF',
    color: '#253047',
  },

  correctInput: {
    borderColor: '#33A56B',
    backgroundColor: '#E4F8ED',
  },

  wrongInput: {
    borderColor: '#E05252',
    backgroundColor: '#FFEBEB',
  },

  submitButton: {
    width: '100%',
    marginTop: 12,
    backgroundColor: '#243B73',
    padding: 15,
    borderRadius: 13,
    alignItems: 'center',
  },

  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  feedbackArea: {
    width: '100%',
    alignItems: 'center',
  },

  correctText: {
    color: '#258657',
    fontWeight: '700',
    fontSize: 17,
    marginTop: 10,
    textAlign: 'center',
  },

  wrongText: {
    color: '#C74444',
    fontWeight: '700',
    fontSize: 17,
    marginTop: 10,
    textAlign: 'center',
  },

  gameOverText: {
    color: '#A63535',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 8,
  },

  noteText: {
    color: '#667085',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 8,
  },

  autoAdvanceText: {
    color: '#98A2B3',
    fontSize: 12,
    marginTop: 12,
  },

  nextButton: {
    backgroundColor: '#4169E1',
    paddingVertical: 14,
    paddingHorizontal: 25,
    borderRadius: 12,
    marginTop: 20,
  },

  nextButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  resultsContainer: {
    minHeight: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },

  resultGlobe: {
    fontSize: 75,
  },

  resultsTitle: {
    fontSize: 34,
    fontWeight: '800',
    color: '#17233C',
    marginTop: 15,
    textAlign: 'center',
  },

  regionText: {
    color: '#748096',
    fontSize: 16,
    marginTop: 8,
  },

  bigScore: {
    fontSize: 68,
    fontWeight: '800',
    color: '#4169E1',
    marginTop: 24,
  },

  percentage: {
    color: '#718096',
    fontSize: 20,
    fontWeight: '700',
  },

  resultsStatsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 22,
  },

  resultMiniCard: {
    width: '31%',
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
  },

  resultMiniNumber: {
    color: '#3155CC',
    fontSize: 22,
    fontWeight: '800',
  },

  resultMiniLabel: {
    color: '#7A869A',
    fontSize: 11,
    marginTop: 4,
  },

  resultMessage: {
    fontSize: 17,
    color: '#55647A',
    marginTop: 20,
    textAlign: 'center',
    lineHeight: 25,
  },

  reviewButton: {
    width: '100%',
    borderWidth: 2,
    borderColor: '#4169E1',
    padding: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 24,
    backgroundColor: '#FFFFFF',
  },

  reviewButtonText: {
    color: '#3155CC',
    fontWeight: '700',
    fontSize: 16,
  },

  homeButton: {
    padding: 16,
    marginTop: 10,
  },

  homeButtonText: {
    color: '#4169E1',
    fontSize: 16,
    fontWeight: '600',
  },

  masteryContainer: {
    padding: 25,
    maxWidth: 700,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 50,
  },

  masteryScreenTitle: {
    color: '#17233C',
    fontSize: 28,
    fontWeight: '800',
  },

  masteryScreenSubtitle: {
    color: '#748096',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 7,
    marginBottom: 18,
  },

  masterySummary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 18,
  },

  masterySummaryCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 10,
    alignItems: 'center',
    marginBottom: 10,
  },

  masterySummaryNumber: {
    color: '#3155CC',
    fontSize: 25,
    fontWeight: '800',
  },

  masterySummaryLabel: {
    color: '#667085',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },

  masteryListTitle: {
    color: '#29364D',
    fontSize: 19,
    fontWeight: '800',
    marginTop: 24,
    marginBottom: 12,
  },

  masteryCountryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    padding: 13,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },

  masteryFlag: {
    width: 62,
    height: 42,
    marginRight: 12,
  },

  masteryCountryInfo: {
    flex: 1,
    paddingRight: 8,
  },

  masteryCountryName: {
    color: '#17233C',
    fontSize: 16,
    fontWeight: '800',
  },

  masteryCountryStats: {
    color: '#7A869A',
    fontSize: 12,
    marginTop: 4,
  },

  masteryBadge: {
    minWidth: 88,
    borderRadius: 11,
    paddingVertical: 7,
    paddingHorizontal: 8,
    alignItems: 'center',
  },

  masteredBadge: {
    backgroundColor: '#E4F8ED',
  },

  learningBadge: {
    backgroundColor: '#EAF0FF',
  },

  needsPracticeBadge: {
    backgroundColor: '#FFF0E6',
  },

  notStudiedBadge: {
    backgroundColor: '#F1F3F6',
  },

  masteryBadgeText: {
    color: '#35425A',
    fontSize: 12,
    fontWeight: '800',
  },

  masteryBadgeLabel: {
    color: '#667085',
    fontSize: 9,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },

  reviewContainer: {
    padding: 25,
    maxWidth: 650,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 50,
  },

  reviewTitle: {
    color: '#17233C',
    fontSize: 30,
    fontWeight: '800',
  },

  reviewSubtitle: {
    color: '#748096',
    fontSize: 15,
    marginTop: 5,
    marginBottom: 20,
  },

  reviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },

  reviewCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  reviewFlag: {
    width: 76,
    height: 52,
    marginRight: 15,
  },

  reviewCountryArea: {
    flex: 1,
  },

  reviewCountry: {
    color: '#17233C',
    fontSize: 19,
    fontWeight: '800',
  },

  reviewCapital: {
    color: '#258657',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 3,
  },

  answerReviewBox: {
    marginTop: 14,
    backgroundColor: '#FFF0F0',
    borderRadius: 11,
    padding: 12,
  },

  answerReviewLabel: {
    color: '#8D5B5B',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },

  userWrongAnswer: {
    color: '#B43F3F',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 4,
  },

  reviewNote: {
    color: '#667085',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 12,
  },
});
