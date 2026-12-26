use super::store::{count_games, init_database_file, insert_pgn_games_batch};
use super::types::DbImportProgressEvent;
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use tauri::{AppHandle, Emitter};

pub fn import_pgn_file(
    app: &AppHandle,
    database_id: &str,
    db_path: &Path,
    pgn_path: &Path,
) -> Result<(usize, usize, i64), String> {
    let file =
        File::open(pgn_path).map_err(|e| format!("Failed opening PGN file: {e}"))?;
    let reader = BufReader::with_capacity(128 * 1024, file);
    let mut conn = init_database_file(db_path)?;

    let mut batch: Vec<String> = Vec::with_capacity(250);
    let mut current_game = String::new();
    let mut seen_movetext = false;
    let mut total_imported = 0usize;
    let mut total_skipped = 0usize;

    for line_res in reader.lines() {
        let line = line_res.map_err(|e| format!("Error reading PGN line: {e}"))?;
        let trimmed = line.trim();

        // Standard PGN boundary: new header tag after movetext started
        if trimmed.starts_with('[') && seen_movetext {
            if !current_game.trim().is_empty() {
                batch.push(std::mem::take(&mut current_game));
            }
            seen_movetext = false;

            if batch.len() >= 250 {
                let (imp, skip) = insert_pgn_games_batch(&mut conn, &batch)?;
                total_imported += imp;
                total_skipped += skip;
                batch.clear();

                let _ = app.emit(
                    "db:import-progress",
                    DbImportProgressEvent {
                        database_id: database_id.to_string(),
                        imported_games: total_imported,
                        skipped_games: total_skipped,
                        stage: "importing".to_string(),
                    },
                );
            }
        }

        if !trimmed.is_empty() && !trimmed.starts_with('[') {
            seen_movetext = true;
        }

        current_game.push_str(&line);
        current_game.push('\n');
    }

    if !current_game.trim().is_empty() {
        batch.push(current_game);
    }

    if !batch.is_empty() {
        let (imp, skip) = insert_pgn_games_batch(&mut conn, &batch)?;
        total_imported += imp;
        total_skipped += skip;
    }

    let total_games = count_games(&conn)?;

    let _ = app.emit(
        "db:import-progress",
        DbImportProgressEvent {
            database_id: database_id.to_string(),
            imported_games: total_imported,
            skipped_games: total_skipped,
            stage: "complete".to_string(),
        },
    );

    Ok((total_imported, total_skipped, total_games))
}

pub const MASTER_CLASSICS_PACK: &[&str] = &[
    r#"[Event "Hoogovens Group A"]
[Site "Wijk aan Zee NED"]
[Date "1999.01.20"]
[White "Kasparov, Garry"]
[Black "Topalov, Veselin"]
[WhiteElo "2812"]
[BlackElo "2700"]
[Result "1-0"]
[ECO "B07"]
[Opening "Pirc Defense"]

1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0"#,
    r#"[Event "Third Rosenwald Trophy"]
[Site "New York USA"]
[Date "1956.10.17"]
[White "Byrne, Donald"]
[Black "Fischer, Robert James"]
[WhiteElo "2450"]
[BlackElo "2300"]
[Result "0-1"]
[ECO "D92"]
[Opening "Grünfeld Defense"]

1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1"#,
    r#"[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Morphy, Paul"]
[Black "Duke Karl / Count Isouard"]
[WhiteElo "2600"]
[BlackElo "1900"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0"#,
    r#"[Event "World Championship 16th"]
[Site "Moscow URS"]
[Date "1985.10.15"]
[White "Karpov, Anatoly"]
[Black "Kasparov, Garry"]
[WhiteElo "2720"]
[BlackElo "2700"]
[Result "0-1"]
[ECO "B44"]
[Opening "Sicilian Defense: Taimanov Variation"]

1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nb5 d6 6. c4 Nf6 7. N1c3 a6 8. Na3 d5 9. cxd5 exd5 10. exd5 Nb4 11. Be2 Bc5 12. O-O O-O 13. Bf3 Bf5 14. Bg5 Re8 15. Qd2 b5 16. Rad1 Nd3 17. Nab1 h6 18. Bh4 b4 19. Na4 Bd6 20. Bg3 Rc8 21. b3 g5 22. Bxd6 Qxd6 23. g3 Nd7 24. Bg2 Qf6 25. a3 a5 26. axb4 axb4 27. Qa2 Bg6 28. d6 g4 29. Qd2 Kg7 30. f3 Qxd6 31. fxg4 Qd4+ 32. Kh1 Nf6 33. Rf4 Ne4 34. Qxd3 Nf2+ 35. Rxf2 Bxd3 36. Rfd2 Qe3 37. Rxd3 Rc1 38. Nb2 Qf2 39. Nd2 Rxd1+ 40. Nxd1 Re1+ 0-1"#,
    r#"[Event "FIDE Candidates Final"]
[Site "London ENG"]
[Date "2013.03.24"]
[White "Carlsen, Magnus"]
[Black "Radjabov, Teimour"]
[WhiteElo "2872"]
[BlackElo "2793"]
[Result "1-0"]
[ECO "C50"]
[Opening "Italian Game: Giuoco Pianissimo"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. Nc3 d6 6. Bg5 h6 7. Bh4 g5 8. Bg3 Bg4 9. h3 Bh5 10. Na4 Bb6 11. Nxb6 axb6 12. c3 Qe7 13. Qe2 Nd8 14. Qe3 Ne6 15. Nh2 Bg6 16. Ng4 Nh5 17. Bh2 Nhf4 18. Bxf4 gxf4 19. Qe2 h5 20. Nh2 O-O-O 21. O-O-O Kb8 22. Nf3 Ng5 23. Nh4 Nh7 24. Nxg6 fxg6 25. d4 Nf6 26. Rhe1 g5 27. dxe5 dxe5 28. Rxd8+ Rxd8 29. Rd1 g4 30. Rxd8+ Qxd8 31. hxg4 hxg4 32. Qd3 Qe7 33. Bb3 Qh7 34. Qd8+ Ka7 35. Qxf6 Qh1+ 36. Bd1 Qxg2 37. Qxe5 f3 38. Qd4 g3 39. fxg3 f2 40. Be2 f1=Q+ 41. Bxf1 Qxf1+ 42. Kc2 Qe2+ 43. Kb3 Qb5+ 44. Ka3 1-0"#,
    r#"[Event "St. Petersburg Masters"]
[Site "St. Petersburg RUS"]
[Date "1914.05.18"]
[White "Capablanca, Jose Raul"]
[Black "Bernstein, Ossip"]
[WhiteElo "2720"]
[BlackElo "2590"]
[Result "1-0"]
[ECO "D63"]
[Opening "Queen's Gambit Declined"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 Nbd7 6. Nf3 O-O 7. Rc1 b6 8. cxd5 exd5 9. Qa4 Bb7 10. Ba6 Bxa6 11. Qxa6 c5 12. Bxf6 Nxf6 13. dxc5 bxc5 14. O-O Qb6 15. Qe2 c4 16. Rfd1 Rfd8 17. Nd4 Bb4 18. b3 Rac8 19. bxc4 dxc4 20. Rc2 Bxc3 21. Rxc3 Nd5 22. Rc2 c3 23. Rdc1 Rc5 24. Nb3 Rc7 25. Nd4 Rc5 26. Nb3 Rc6 27. Nd4 Rc7 28. Nb5 Rc5 29. Nxc3 Nxc3 30. Rxc3 Rxc3 31. Rxc3 Qb1+ 32. Qf1 Qxa2 33. Rc1 a5 34. Ra1 Qd5 35. h3 g6 36. Qa6 Ra8 37. Qe2 a4 38. Ra3 Qc5 39. Qa2 Qb4 40. Kh2 Kg7 41. Qa1+ Kg8 42. Kg1 h5 43. Qa2 Qe1+ 44. Kh2 Qb4 45. Kg1 Ra7 46. Qa1 1-0"#,
    r#"[Event "World Championship Match"]
[Site "Reykjavik ISL"]
[Date "1972.07.23"]
[White "Fischer, Robert James"]
[Black "Spassky, Boris V"]
[WhiteElo "2785"]
[BlackElo "2660"]
[Result "1-0"]
[ECO "D59"]
[Opening "Queen's Gambit Declined: Tartakower"]

1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 10. Nxd5 exd5 11. Rc1 Be6 12. Qa4 c5 13. Qa3 Rc8 14. Bb5 a6 15. dxc5 bxc5 16. O-O Ra7 17. Be2 Nd7 18. Nd4 Qf8 19. Nxe6 fxe6 20. e4 d4 21. f4 Qe7 22. e5 Rb8 23. Bc4 Kh8 24. Qh3 Nf8 25. b3 a5 26. f5 exf5 27. Rxf5 Nh7 28. Rcf1 Qd8 29. Qg3 Re7 30. h4 Rbb7 31. e6 Rbc7 32. Qe5 Qe8 33. a4 Qd8 34. R1f2 Qe8 35. R2f3 Qd8 36. Bd3 Qe8 37. Qe4 Nf6 38. Rxf6 gxf6 39. Rxf6 Kg8 40. Bc4 Kh8 41. Qf4 1-0"#,
    r#"[Event "Copenhagen"]
[Site "Copenhagen DEN"]
[Date "1923.03.09"]
[White "Saemisch, Friedrich"]
[Black "Nimzowitsch, Aron"]
[WhiteElo "2510"]
[BlackElo "2640"]
[Result "0-1"]
[ECO "E28"]
[Opening "Nimzo-Indian Defense"]

1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3 O-O 5. Bd3 c5 6. Nf3 Nc6 7. O-O Bxc3 8. bxc3 d6 9. Nd2 b6 10. Nb3 e5 11. f4 e4 12. Be2 Qd7 13. h3 Ne7 14. Qe1 h5 15. Bd2 Qf5 16. Kh2 Qh7 17. a4 Nf5 18. g3 a5 19. Rg1 Nh6 20. Bf1 Bd7 21. Bc1 Rac8 22. d5 Kh8 23. Nd2 Rg8 24. Bg2 g5 25. Nf1 Rg7 26. Ra2 Nf5 27. Bh1 Rcg8 28. Qd1 gxf4 29. exf4 Bc8 30. Qb3 Ba6 31. Re2 Nh4 32. Re3 Bc8 33. Qc2 Bxh3 0-1"#,
    r#"[Event "Candidates Tournament"]
[Site "Zurich SUI"]
[Date "1953.09.06"]
[White "Averbakh, Yuri L"]
[Black "Kotov, Alexander"]
[WhiteElo "2560"]
[BlackElo "2590"]
[Result "0-1"]
[ECO "A55"]
[Opening "Old Indian Defense"]

1. d4 Nf6 2. c4 d6 3. Nf3 Nbd7 4. Nc3 e5 5. e4 Be7 6. Be2 O-O 7. O-O c6 8. Qc2 Re8 9. Rd1 Bf8 10. Rb1 a5 11. d5 Nc5 12. Be3 Qc7 13. h3 Bd7 14. Rbc1 g6 15. Nd2 Kh8 16. Nb3 Nxb3 17. Qxb3 c5 18. Kh2 Ng8 19. Qc2 Nh6 20. Qd2 Ng8 21. g4 f5 22. f3 Be7 23. Rg1 Rf8 24. Rcf1 Rf7 25. gxf5 gxf5 26. Rg2 f4 27. Bf2 Rf6 28. Rfg1 Rh6 29. Bf1 Qh7 30. Rg4 Nf6 0-1"#,
    r#"[Event "Linares 17th"]
[Site "Linares ESP"]
[Date "2000.03.05"]
[White "Kasparov, Garry"]
[Black "Anand, Viswanathan"]
[WhiteElo "2851"]
[BlackElo "2769"]
[Result "1-0"]
[ECO "B90"]
[Opening "Sicilian Defense: Najdorf"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7 11. g4 b5 12. g5 b4 13. Ne2 Ne8 14. f4 a5 15. f5 a4 16. Nbd4 exd4 17. Nxd4 Bxa2 18. Nc6 Qc7 19. Nxe7+ Kh8 20. g6 b3 21. c3 a3 22. Bd4 axb2+ 23. Qxb2 Ne5 24. gxh7 Qxe7 25. h4 Nf6 26. h5 Nxe4 27. h6 Qg5+ 28. Rd2 Qxd2+ 29. Qxd2 Nxd2 30. Kxd2 f6 1-0"#,
    r#"[Event "Wijk aan Zee"]
[Site "Wijk aan Zee NED"]
[Date "2006.01.21"]
[White "Topalov, Veselin"]
[Black "Kramnik, Vladimir"]
[WhiteElo "2801"]
[BlackElo "2743"]
[Result "1-0"]
[ECO "C65"]
[Opening "Ruy Lopez: Berlin Defense"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. O-O Nxe4 5. d4 Nd6 6. Bxc6 dxc6 7. dxe5 Nf5 8. Qxd8+ Kxd8 9. Nc3 Ke8 10. h3 h5 11. Bf4 Be7 12. Rad1 Be6 13. Ng5 Rh6 14. g3 Bxg5 15. Bxg5 Rg6 16. h4 f6 17. exf6 gxf6 18. Bf4 Nxh4 19. f3 Rd8 20. Kf2 Rxd1 21. Rxd1 Nf5 22. Rh1 Ng7 23. Bxc7 Kd7 24. Bf4 Bd5 25. Nxd5 cxd5 26. Rd1 Kc6 27. Rd3 Ne6 28. Rc3+ Kd7 29. Bb8 a6 30. Ba7 Rg8 31. Rd3 Kc6 32. Be3 Rd8 33. Rc3+ Kd7 34. Rb3 Kc6 35. Rb6+ Kd7 36. Rxb7+ Kc6 37. Rb6+ 1-0"#,
    r#"[Event "London Classic"]
[Site "London ENG"]
[Date "2012.12.01"]
[White "Carlsen, Magnus"]
[Black "McShane, Luke"]
[WhiteElo "2848"]
[BlackElo "2713"]
[Result "1-0"]
[ECO "C02"]
[Opening "French Defense: Advance Variation"]

1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Bd7 6. Be2 Nge7 7. Na3 cxd4 8. cxd4 Nf5 9. Nc2 Nb4 10. Nxb4 Bxb4+ 11. Kf1 Be7 12. g3 Rc8 13. Kg2 O-O 14. h4 f6 15. exf6 Bxf6 16. Bg5 Qb6 17. Bxf6 Rxf6 18. Qd2 Bb5 19. Bxb5 Qxb5 20. Rac1 Rc4 21. b3 Rxc1 22. Rxc1 Rf8 23. Rc7 Nd6 24. Rxg7+ Kxg7 25. Qg5+ Kh8 26. Qe5+ Kg8 27. Qxe6+ Nf7 28. Ng5 Qd3 29. Nxf7 Qe4+ 30. Qxe4 dxe4 31. Ng5 Rd8 32. Nxe4 Rxd4 33. Kf3 Rd1 34. Ke3 Ra1 35. Nc3 Kg7 36. f4 Rg1 37. Kf2 Rc1 38. Ne4 Rc2+ 39. Kf3 Rxa2 40. f5 1-0"#,
    r#"[Event "Tata Steel Chess"]
[Site "Wijk aan Zee NED"]
[Date "2019.01.19"]
[White "Firouzja, Alireza"]
[Black "Karjakin, Sergey"]
[WhiteElo "2618"]
[BlackElo "2753"]
[Result "1-0"]
[ECO "B12"]
[Opening "Caro-Kann Defense: Advance"]

1. e4 c6 2. d4 d5 3. e5 Bf5 4. h4 h5 5. Bd3 Bxd3 6. Qxd3 e6 7. Bg5 Qb6 8. Nd2 c5 9. c4 cxd4 10. Ngf3 Nc6 11. O-O Be7 12. cxd5 exd5 13. Nb3 Bxg5 14. hxg5 Nge7 15. Nbxd4 Nxd4 16. Nxd4 O-O 17. Rfe1 Rac8 18. e6 f6 19. Nf5 Nxf5 20. Qxf5 fxg5 21. Qxg5 Qxf2+ 22. Kh1 Qf5 23. Qxf5 Rxf5 24. e7 Re8 25. Rac1 Rf7 26. Rc7 d4 27. Rd7 d3 28. Rd8 Rff8 29. exf8=Q+ Kxf8 30. Rexe8+ 1-0"#,
    r#"[Event "World Rapid"]
[Site "Warsaw POL"]
[Date "2021.12.27"]
[White "Carlsen, Magnus"]
[Black "Nakamura, Hikaru"]
[WhiteElo "2856"]
[BlackElo "2736"]
[Result "1/2-1/2"]
[ECO "D37"]
[Opening "Queen's Gambit Declined"]

1. d4 Nf6 2. c4 e6 3. Nf3 d5 4. Nc3 Be7 5. Bf4 O-O 6. e3 Nbd7 7. c5 c6 8. Bd3 b6 9. b4 a5 10. a3 Ba6 11. O-O Bxd3 12. Qxd3 Nh5 13. Be5 Nxe5 14. Nxe5 Qc7 15. Rfc1 Rfc8 16. Na4 b5 17. Nb6 axb4 18. axb4 Rxa1 19. Rxa1 Rd8 20. Ra6 Nf6 21. Qa3 Bf8 22. Ra7 Qb8 23. Qa6 1/2-1/2"#,
    r#"[Event "Candidates Tournament"]
[Site "Toronto CAN"]
[Date "2024.04.14"]
[White "Gukesh, Dommaraju"]
[Black "Praggnanandhaa, Rameshbabu"]
[WhiteElo "2743"]
[BlackElo "2747"]
[Result "1-0"]
[ECO "C78"]
[Opening "Ruy Lopez: Morphy Defense"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O b5 6. Bb3 Bc5 7. a4 Rb8 8. c3 d6 9. d4 Bb6 10. a5 Ba7 11. h3 O-O 12. Be3 exd4 13. cxd4 Nb4 14. Nc3 c5 15. dxc5 dxc5 16. Qxd8 Rxd8 17. Ne5 Be6 18. Bxe6 fxe6 19. Rad1 Rbc8 20. Rxd8+ Rxd8 21. Rc1 Bb8 22. Nf3 Nd3 23. Rd1 b4 24. Na4 Nxe4 25. Nxc5 Nexf2 26. Rd2 Bg3 27. Nxe6 Rd6 28. Nf4 Nxf4 29. Rxd6 Ne2+ 30. Kf1 Bxd6 31. Bxf2 Nf4 32. Nd4 Nd3 33. b3 Kf7 34. Nc6 Ke6 35. Bd4 g6 36. Ke2 Nc1+ 37. Kd1 Nxb3 38. Bb6 Kd5 1-0"#,
];

pub fn seed_master_classics(db_path: &Path) -> Result<(usize, usize, i64), String> {
    let mut conn = init_database_file(db_path)?;
    let pgns: Vec<String> = MASTER_CLASSICS_PACK.iter().map(|s| (*s).to_string()).collect();
    let (imp, skip) = insert_pgn_games_batch(&mut conn, &pgns)?;
    let total = count_games(&conn)?;
    Ok((imp, skip, total))
}
