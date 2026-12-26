/// Simplified Glicko-2 rating update for local offline puzzle rating tracking.
/// Score: `1.0` for solved, `0.0` for failed.
pub fn update_glicko2(
    rating: f64,
    rd: f64,
    volatility: f64,
    opp_rating: f64,
    opp_rd: f64,
    score: f64,
) -> (f64, f64, f64) {
    const SCALE: f64 = 173.7178;
    const TAU: f64 = 0.5;

    let mu = (rating - 1500.0) / SCALE;
    let phi = (rd / SCALE).max(0.15);
    let mu_j = (opp_rating - 1500.0) / SCALE;
    let phi_j = (opp_rd / SCALE).max(0.15);

    let g = 1.0 / (1.0 + 3.0 * phi_j * phi_j / (std::f64::consts::PI * std::f64::consts::PI)).sqrt();
    let e = 1.0 / (1.0 + (-g * (mu - mu_j)).exp());

    let v = 1.0 / (g * g * e * (1.0 - e));
    let delta = v * g * (score - e);

    // One-step volatility refinement
    let a = (volatility * volatility).ln();
    let x_new = if delta * delta > phi * phi + v {
        (delta * delta - phi * phi - v).ln()
    } else {
        a - TAU * 0.25
    };
    let next_vol = ((a + x_new) * 0.5).exp().clamp(0.03, 0.12);

    let phi_star = (phi * phi + next_vol * next_vol).sqrt();
    let next_phi = 1.0 / ((1.0 / (phi_star * phi_star)) + (1.0 / v)).sqrt();
    let next_mu = mu + next_phi * next_phi * g * (score - e);

    let next_rating = (next_mu * SCALE + 1500.0).clamp(400.0, 3200.0);
    let next_rd = (next_phi * SCALE).clamp(45.0, 350.0);

    (
        (next_rating * 10.0).round() / 10.0,
        (next_rd * 10.0).round() / 10.0,
        (next_vol * 10000.0).round() / 10000.0,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn glicko2_adjusts_rating_and_rd() {
        let (r_win, rd_win, _) = update_glicko2(1500.0, 200.0, 0.06, 1550.0, 80.0, 1.0);
        assert!(r_win > 1500.0);
        assert!(rd_win < 200.0);

        let (r_loss, _, _) = update_glicko2(1500.0, 200.0, 0.06, 1450.0, 80.0, 0.0);
        assert!(r_loss < 1500.0);
    }
}
