// Browser-only support for board replays and paired strategy comparisons.
use serde::Serialize;

fn snapshot(state: &State, player: usize) -> Value {
    let view = |p: &PlayedCard| json!({
        "name":p.get_name(), "hp":p.get_remaining_hp(), "maxHp":p.get_effective_total_hp(),
        "energy":p.attached_energy.len()
    });
    let cards = &state.in_play_pokemon[player];
    json!({
        "active":cards[0].as_ref().map(view),
        "bench":cards.iter().skip(1).flatten().map(view).collect::<Vec<_>>(),
        "deck":state.decks[player].cards.len(),"hand":state.hands[player].len(),
        "points":state.points[player]
    })
}

#[derive(Default)]
struct Trace {
    sum: [f64; FEATURES],
    decisions: usize,
}

impl Trace {
    fn record(&mut self, chosen: [f64; FEATURES], total: [f64; FEATURES], count: usize) {
        for i in 0..FEATURES {
            self.sum[i] += chosen[i] - total[i] / count as f64;
        }
        self.decisions += 1;
    }
}

fn seed(prefix: &str, id: &str, index: usize) -> u32 {
    format!("{prefix}:{id}:{index}").bytes()
        .fold(0x811c9dc5, |h, c| (h ^ c as u32).wrapping_mul(16777619))
}

#[derive(Deserialize)]
struct TestChunk {
    deck: List,
    enemy: List,
    weights: Vec<f64>,
    enemy_weights: Vec<f64>,
    seed_prefix: String,
    opponent_id: String,
    start_idx: usize,
    count: usize,
    total_per_opp: usize,
}

fn test_chunk(q: TestChunk) -> Result<Value,String> {
    let end = q.start_idx.checked_add(q.count).filter(|&n| n <= q.total_per_opp)
        .ok_or("無效的測試範圍")?;
    let mut outcomes = String::new();
    let mut turns = Vec::new();
    for i in q.start_idx..end {
        let result = game(Match {
            deck:q.deck.clone(), enemy:q.enemy.clone(), weights:q.weights.clone(),
            enemy_weights:Some(q.enemy_weights.clone()), replay:false,
            seed:seed(&q.seed_prefix, &q.opponent_id, i),
            first:usize::from(i >= q.total_per_opp / 2),
        })?;
        outcomes.push(match result["outcome"].as_str() {
            Some("win") => 'W', Some("loss") => 'L', _ => 'D'
        });
        turns.push(result["turns"].clone());
    }
    Ok(json!({"opponentId":q.opponent_id,"startIdx":q.start_idx,"outcomes":outcomes,"turns":turns}))
}

#[derive(Default,Serialize,Clone)]
struct Counts {
    games: usize,
    wins: usize,
    draws: usize,
    losses: usize,
}

impl Counts {
    fn add(&mut self, outcome: &str) {
        self.games += 1;
        match outcome {
            "win" => self.wins += 1,
            "loss" => self.losses += 1,
            _ => self.draws += 1,
        }
    }
}

#[derive(Default,Serialize,Clone)]
#[serde(rename_all="camelCase")]
struct Stats {
    #[serde(flatten)]
    counts: Counts,
    win_feat_count: usize,
    loss_feat_count: usize,
    win_feat_sum: [f64; FEATURES],
    loss_feat_sum: [f64; FEATURES],
}

impl Stats {
    fn add(&mut self, outcome: &str, trace: &Trace) {
        self.counts.add(outcome);
        if trace.decisions == 0 { return; }
        let (sum, count) = match outcome {
            "win" => (&mut self.win_feat_sum, &mut self.win_feat_count),
            "loss" => (&mut self.loss_feat_sum, &mut self.loss_feat_count),
            _ => return,
        };
        *count += 1;
        for (dst, value) in sum.iter_mut().zip(trace.sum) {
            *dst += value / trace.decisions as f64;
        }
    }
}

#[derive(Deserialize)]
struct Enemy {
    id: String,
    #[serde(flatten)]
    list: List,
}

#[derive(Deserialize)]
struct ExploreChunk {
    deck: List,
    enemies: Vec<Enemy>,
    candidates: Vec<Vec<f64>>,
    enemy_weights: Vec<f64>,
    seed_prefix: String,
    games_per_opponent: usize,
    start_game: usize,
    count: usize,
}

#[derive(Serialize)]
#[serde(rename_all="camelCase")]
struct OpponentStats<'a> {
    id: &'a str,
    #[serde(flatten)]
    stats: Stats,
    by_candidate: Vec<Counts>,
}

fn explore_chunk(q: ExploreChunk) -> Result<Value,String> {
    let per = q.games_per_opponent;
    let n = q.candidates.len();
    if per == 0 || n == 0 { return Err("需要候選策略及對局數".into()); }
    let total = per.checked_mul(q.enemies.len()).ok_or("對局數過大")?;
    let end = q.start_game.checked_add(q.count).filter(|&i| i <= total).ok_or("無效的探索範圍")?;
    let mut candidates = vec![Stats::default(); n];
    let mut opponents: Vec<_> = q.enemies.iter().map(|e| OpponentStats {
        id:&e.id, stats:Stats::default(), by_candidate:vec![Counts::default(); n],
    }).collect();
    let mut counts = Counts::default();
    let mut turns = 0u64;
    for i in q.start_game..end {
        let oi = i / per;
        let slot = i % per;
        let ci = slot % n;
        let enemy = &q.enemies[oi];
        // Candidates in a round face the same shuffle and starting seat.
        let round = slot / n;
        let pairs = (per / n / 2).max(1);
        let first = usize::from(round >= pairs);
        let mut trace = Trace::default();
        let result = simulate(Match {
            deck:q.deck.clone(), enemy:enemy.list.clone(), weights:q.candidates[ci].clone(),
            enemy_weights:Some(q.enemy_weights.clone()), replay:false,
            seed:seed(&q.seed_prefix, &enemy.id, round % pairs),
            first,
        }, Some(&mut trace))?;
        let outcome = result["outcome"].as_str().ok_or("缺少勝負結果")?;
        counts.add(outcome);
        turns += result["turns"].as_u64().ok_or("缺少回合數")?;
        candidates[ci].add(outcome, &trace);
        opponents[oi].stats.add(outcome, &trace);
        opponents[oi].by_candidate[ci].add(outcome);
    }
    Ok(json!({"startGame":q.start_game,"completed":counts.games,
        "wins":counts.wins,"losses":counts.losses,"draws":counts.draws,
        "turnsSum":turns,"byCandidate":candidates,"byOpponent":opponents}))
}
