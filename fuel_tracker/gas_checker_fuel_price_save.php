<?php
declare(strict_types=1);

require_once __DIR__ . '/auth_guard.php';
requireFuelRole('gas_checker', 'json');
requireFuelAjaxRequest();
require_once __DIR__ . '/rate_limiter.php';
require_rate_limit(15, 60, 'gas_checker_fuel_price_save', 'json');
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/fuel_budget_data.php';

header('Content-Type: application/json; charset=UTF-8');

function gasCheckerFuelPriceJson(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

$input = json_decode(file_get_contents('php://input') ?: '', true);
if (!is_array($input)) {
    $input = $_POST;
}
requireFuelCsrfToken($input['csrf_token'] ?? '', 'json');

try {
    $manilaToday = new DateTimeImmutable('today', new DateTimeZone('Asia/Manila'));
    if ((int) $manilaToday->format('N') !== 2) {
        throw new InvalidArgumentException('Weekly fuel prices can only be entered from the Gas Checker on Tuesday.');
    }

    $expectedTuesday = fuelBudgetTuesdayForDate($manilaToday->format('Y-m-d'));
    $weekStart = trim((string) ($input['week_start'] ?? ''));
    if ($weekStart !== $expectedTuesday) {
        throw new InvalidArgumentException('The weekly price date is no longer current. Refresh the page and try again.');
    }

    $existingPrice = fuelBudgetWeeklyFuelPriceForWeek($conn, $expectedTuesday);
    if ($existingPrice !== null) {
        gasCheckerFuelPriceJson([
            'success' => true,
            'message' => 'Tuesday fuel prices were already saved. You may continue with the Gas Checker.',
            'price' => $existingPrice,
        ]);
    }

    $dieselPrice = filter_var($input['diesel_price'] ?? null, FILTER_VALIDATE_FLOAT);
    $silverPrice = filter_var($input['unleaded_price'] ?? null, FILTER_VALIDATE_FLOAT);
    if ($dieselPrice === false || (float) $dieselPrice <= 0) {
        throw new InvalidArgumentException('Enter a Diesel price greater than zero.');
    }
    if ($silverPrice === false || (float) $silverPrice <= 0) {
        throw new InvalidArgumentException('Enter a Silver price greater than zero.');
    }

    $sourceNote = trim((string) ($input['source_note'] ?? ''));
    if (mb_strlen($sourceNote) > 255) {
        throw new InvalidArgumentException('The source note must be 255 characters or fewer.');
    }

    $updatedBy = trim((string) ($_SESSION['username'] ?? $_SESSION['name'] ?? 'Gas Checker'));
    fuelBudgetSaveWeeklyFuelPrice(
        $conn,
        $expectedTuesday,
        (float) $dieselPrice,
        (float) $silverPrice,
        $sourceNote,
        $updatedBy
    );

    gasCheckerFuelPriceJson([
        'success' => true,
        'message' => 'Tuesday fuel prices saved. You may continue with the Gas Checker.',
        'price' => fuelBudgetWeeklyFuelPriceForWeek($conn, $expectedTuesday),
    ]);
} catch (InvalidArgumentException $e) {
    gasCheckerFuelPriceJson(['success' => false, 'message' => $e->getMessage()], 422);
} catch (Throwable $e) {
    error_log('Gas checker weekly fuel price save error: ' . $e->getMessage());
    gasCheckerFuelPriceJson(['success' => false, 'message' => 'Unable to save weekly fuel prices. Please try again.'], 500);
}
