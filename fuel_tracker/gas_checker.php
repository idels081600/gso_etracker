<?php
require_once __DIR__ . '/auth_guard.php';
requireFuelRole('gas_checker');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/fuel_budget_data.php';

function gasCheckerEscape($value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function renderIconLabel(string $icon, string $label): void
{
    ?>
    <i class="fas <?= gasCheckerEscape($icon) ?> me-1"></i><?= gasCheckerEscape($label) ?>
    <?php
}

function renderReferenceRow(string $label, string $id): void
{
    ?>
    <div class="gas-item">
        <span><?= gasCheckerEscape($label) ?></span>
        <strong id="<?= gasCheckerEscape($id) ?>">--</strong>
    </div>
    <?php
}


function renderActualInput(array $field): void
{
    ?>
    <div class="col-md-4 mb-3">
        <label for="<?= gasCheckerEscape($field['id']) ?>" class="form-label">
            <?php renderIconLabel($field['icon'], $field['label']); ?>
            <span class="text-danger">*</span>
        </label>
        <?php if (!empty($field['suffix'])): ?>
            <div class="input-group">
                <input type="<?= gasCheckerEscape($field['type']) ?>" class="form-control" id="<?= gasCheckerEscape($field['id']) ?>"
                    name="<?= gasCheckerEscape($field['name']) ?>" placeholder="<?= gasCheckerEscape($field['placeholder']) ?>"
                    min="<?= gasCheckerEscape($field['min']) ?>" step="<?= gasCheckerEscape($field['step']) ?>" required>
                <span class="input-group-text"><?= gasCheckerEscape($field['suffix']) ?></span>
                <div class="invalid-feedback">
                    <?= gasCheckerEscape($field['feedback']) ?>
                </div>
            </div>
        <?php else: ?>
            <input type="<?= gasCheckerEscape($field['type']) ?>" class="form-control" id="<?= gasCheckerEscape($field['id']) ?>"
                name="<?= gasCheckerEscape($field['name']) ?>" placeholder="<?= gasCheckerEscape($field['placeholder']) ?>" required>
            <div class="invalid-feedback">
                <?= gasCheckerEscape($field['feedback']) ?>
            </div>
        <?php endif; ?>
    </div>
    <?php
}

$referenceRows = [
    'Vehicle' => 'checkVehicle',
    'Fuel Type Issued' => 'checkFuelType',
    'Liters Issued' => 'checkLitersIssued',
    'Issuance Reference #' => 'checkIssuanceRef',
];

$actualFields = [
    [
        'id' => 'checkOdometer',
        'name' => 'odometer',
        'type' => 'number',
        'icon' => 'fa-tachometer-alt',
        'label' => 'Latest Odometer Reading',
        'placeholder' => 'Enter odometer reading',
        'min' => '0',
        'step' => '1',
        'suffix' => 'km',
        'feedback' => 'Please enter the latest odometer reading.',
    ],
    [
        'id' => 'checkDriver',
        'name' => 'driver',
        'type' => 'text',
        'icon' => 'fa-user',
        'label' => 'Driver Name',
        'placeholder' => 'e.g. Juan Dela Cruz',
        'feedback' => "Please enter the driver's name.",
    ],
    [
        'id' => 'checkActual',
        'name' => 'actual_fuel',
        'type' => 'number',
        'icon' => 'fa-tint',
        'label' => 'Actual Fueled Up',
        'placeholder' => 'Enter actual liters',
        'min' => '0',
        'step' => '0.01',
        'suffix' => 'L',
        'feedback' => 'Please enter the actual fueled up amount.',
    ],
];
$fuelPriceTuesday = '';
$showTuesdayFuelPricePrompt = false;
try {
    $manilaToday = new DateTimeImmutable('today', new DateTimeZone('Asia/Manila'));
    $fuelPriceTuesday = fuelBudgetTuesdayForDate($manilaToday->format('Y-m-d'));
    $showTuesdayFuelPricePrompt = (int) $manilaToday->format('N') === 2
        && fuelBudgetWeeklyFuelPriceForWeek($conn, $fuelPriceTuesday) === null;
} catch (Throwable $e) {
    error_log('Gas checker weekly price prompt error: ' . $e->getMessage());
}
?>
<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gas Checker</title>

    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet" integrity="sha384-QWTKZyjpPEjISv5WaRU9OFeRpok6YctnYmDr5pNlyT2bRjXh0JMhjY6hW+ALEwIH" crossorigin="anonymous">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
    <link rel="stylesheet" href="fuel_dashboard.css">
    <link rel="stylesheet" href="gas_checker.css">
</head>

<body class="checker-page">
    <nav class="navbar navbar-expand-md checker-navbar" aria-label="Gas checker navigation">
        <div class="container-fluid checker-navbar-inner">
            <a class="navbar-brand checker-navbar-brand" href="gas_checker.php">
                <span class="checker-navbar-icon">
                    <i class="fas fa-gas-pump"></i>
                </span>
                <span>
                    <strong>Fuel Tracker</strong>
                    <small>Gas Checker</small>
                </span>
            </a>
            <button class="navbar-toggler checker-navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#checkerNavbarMenu" aria-controls="checkerNavbarMenu" aria-expanded="false" aria-label="Toggle navigation">
                <span class="navbar-toggler-icon"></span>
            </button>
            <div class="collapse navbar-collapse" id="checkerNavbarMenu">
                <div class="navbar-nav ms-auto checker-navbar-actions">
                    <button type="button" class="btn checker-nav-action js-reset-all">
                        <i class="fas fa-rotate-left me-1"></i>Reset
                    </button>
                    <a href="../logout.php" class="btn checker-nav-action checker-nav-logout">
                        <i class="fas fa-sign-out-alt me-1"></i>Logout
                    </a>
                </div>
            </div>
        </div>
    </nav>

    <main class="container-fluid checker-shell">
        <section class="checker-search-section" aria-labelledby="checkerSearchTitle">
            <div class="checker-lookup-copy">
                <div class="checker-section-label">Fuel release verification</div>
                <h1 id="checkerSearchTitle">Find an approved issuance</h1>
                <p>Enter the vehicle or voucher reference, then confirm the actual fuel-up details.</p>
                <label class="checker-search-label" for="issuanceIdSearch">Vehicle or voucher reference</label>
                <div class="checker-search-control">
                    <div class="input-group input-group-lg checker-id-group">
                        <input type="text" class="form-control form-control-lg" id="issuanceIdSearch"
                            placeholder="Enter tricycle number or voucher" autocomplete="off">
                        <button class="btn btn-primary btn-lg" id="searchIssuanceBtn" type="button">
                            <i class="fas fa-search me-1"></i>Find issuance
                        </button>
                    </div>
                    <button class="btn btn-outline-secondary btn-lg checker-qr-btn" type="button" id="scanQrBtn" data-bs-toggle="modal" data-bs-target="#qrScannerModal">
                        <i class="fas fa-qrcode me-1"></i>Scan QR
                    </button>
                </div>
            </div>
            <div class="checker-current-card" aria-live="polite">
                <span class="checker-current-icon"><i class="fas fa-car-side"></i></span>
                <div>
                    <div class="checker-current-label">Selected vehicle</div>
                    <div class="checker-current-value" id="currentCheckerVehicle">None selected</div>
                    <div class="checker-current-help" id="currentCheckerHelp">Search or scan to begin</div>
                </div>
            </div>
        </section>

        <section class="checker-form-section" id="checkerFormSection" aria-labelledby="checkerFormTitle">
            <div class="checker-work-card">
                <div class="checker-work-header">
                    <span class="checker-verified-mark"><i class="fas fa-check"></i></span>
                    <div>
                        <div class="checker-section-label">Issuance verified</div>
                        <h2 id="checkerFormTitle">Record the completed fuel-up</h2>
                        <p>Confirm the issued details, enter the actual readings, and collect the driver's signature.</p>
                    </div>
                </div>
                <div class="checker-work-body">
                    <form id="checkerForm" novalidate>
                        <input type="hidden" id="checkerCsrfToken" name="csrf_token"
                            value="<?= gasCheckerEscape(fuelAuthCsrfToken()) ?>">
                        <div class="checker-workspace-grid">
                            <aside class="issued-gas-info" aria-labelledby="issuedReferenceTitle">
                                <div class="checker-panel-heading">
                                    <span class="checker-panel-icon"><i class="fas fa-file-invoice"></i></span>
                                    <div>
                                        <h3 id="issuedReferenceTitle">Issued reference</h3>
                                        <p>Approved voucher details</p>
                                    </div>
                                </div>
                                <?php foreach ($referenceRows as $label => $id): ?>
                                    <?php renderReferenceRow($label, $id); ?>
                                <?php endforeach; ?>
                            </aside>

                            <div class="checker-entry-panel">
                                <div class="checker-panel-heading">
                                    <span class="checker-panel-icon"><i class="fas fa-gauge-high"></i></span>
                                    <div>
                                        <h3>Actual fuel-up details</h3>
                                        <p>Enter the final readings from the station</p>
                                    </div>
                                </div>
                                <div class="row g-3 checker-actual-fields">
                                    <?php foreach ($actualFields as $field): ?>
                                        <?php renderActualInput($field); ?>
                                    <?php endforeach; ?>
                                </div>
                            </div>
                        </div>

                        <section class="checker-signature-section" aria-labelledby="signatureSectionTitle">
                            <div class="checker-signature-heading">
                                <div>
                                    <h3 id="signatureSectionTitle"><i class="fas fa-signature me-2"></i>Driver e-signature</h3>
                                    <p>Ask the driver to sign inside the box using a mouse or touch screen.</p>
                                </div>
                                <button type="button" class="btn btn-outline-secondary btn-sm" id="clearSignatureBtn">
                                    <i class="fas fa-eraser me-1"></i>Clear signature
                                </button>
                            </div>
                            <label for="checkSignaturePad" class="visually-hidden">Driver e-signature</label>
                            <div class="signature-pad-wrap">
                                <canvas id="checkSignaturePad" class="signature-pad" width="900" height="220" aria-label="Driver e-signature pad"></canvas>
                                <input type="hidden" id="checkSignature" name="signature" required>
                                <div class="signature-placeholder" id="signaturePlaceholder">Driver signs here</div>
                            </div>
                            <div class="invalid-feedback d-block d-none" id="signatureFeedback">
                                Please provide the driver's e-signature.
                            </div>
                        </section>

                        <div class="checker-form-actions">
                            <button type="button" class="btn btn-outline-secondary btn-lg js-reset-all">Cancel</button>
                            <button type="button" class="btn btn-primary btn-lg" id="submitCheckBtn">
                                <i class="fas fa-check me-1"></i>Complete fuel-up
                            </button>
                        </div>

                        <div id="checkResult"></div>
                    </form>
                </div>
            </div>
        </section>
    </main>

    <div class="modal fade checker-price-modal" id="weeklyFuelPriceModal" tabindex="-1"
        aria-labelledby="weeklyFuelPriceModalLabel" aria-describedby="weeklyFuelPriceModalHelp"
        aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered">
            <div class="modal-content">
                <div class="modal-header checker-modal-header checker-price-modal-header">
                    <div>
                        <div class="checker-price-modal-kicker">Tuesday price update</div>
                        <h5 class="modal-title" id="weeklyFuelPriceModalLabel">
                            <i class="fas fa-gas-pump me-2"></i>Enter Weekly Fuel Prices
                        </h5>
                    </div>
                </div>
                <form id="weeklyFuelPriceForm" novalidate>
                    <div class="modal-body">
                        <p class="text-muted mb-3" id="weeklyFuelPriceModalHelp">
                            Enter the Caltex CPG prices for this Tuesday before continuing to the Gas Checker.
                        </p>
                        <div class="checker-price-week mb-3">
                            <span>Effective Tuesday</span>
                            <strong><?= gasCheckerEscape($fuelPriceTuesday !== '' ? date('F j, Y', strtotime($fuelPriceTuesday)) : '--') ?></strong>
                        </div>
                        <input type="hidden" id="checkerFuelPriceWeek" value="<?= gasCheckerEscape($fuelPriceTuesday) ?>">
                        <div class="row g-3">
                            <div class="col-md-6">
                                <label for="checkerDieselPrice" class="form-label fw-semibold">Diesel price</label>
                                <div class="input-group">
                                    <span class="input-group-text">&#8369;</span>
                                    <input type="number" class="form-control" id="checkerDieselPrice" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" required>
                                    <span class="input-group-text">/ L</span>
                                    <div class="invalid-feedback">Enter a Diesel price greater than zero.</div>
                                </div>
                            </div>
                            <div class="col-md-6">
                                <label for="checkerSilverPrice" class="form-label fw-semibold">Silver price</label>
                                <div class="input-group">
                                    <span class="input-group-text">&#8369;</span>
                                    <input type="number" class="form-control" id="checkerSilverPrice" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" required>
                                    <span class="input-group-text">/ L</span>
                                    <div class="invalid-feedback">Enter a Silver price greater than zero.</div>
                                </div>
                                <div class="form-text">Saved as the system's unleaded price.</div>
                            </div>
                            <div class="col-12">
                                <label for="checkerFuelPriceSource" class="form-label fw-semibold">Source note <span class="text-muted fw-normal">(optional)</span></label>
                                <input type="text" class="form-control" id="checkerFuelPriceSource" maxlength="255" placeholder="e.g. Caltex CPG">
                            </div>
                        </div>
                        <div class="alert alert-danger d-none mt-3 mb-0" id="weeklyFuelPriceError" role="alert"></div>
                    </div>
                    <div class="modal-footer">
                        <span class="checker-price-required-note me-auto"><i class="fas fa-lock me-1"></i>Both prices are required.</span>
                        <button type="submit" class="btn btn-primary" id="saveCheckerFuelPriceBtn">
                            <i class="fas fa-save me-1"></i>Save Weekly Prices
                        </button>
                    </div>
                </form>
            </div>
        </div>
    </div>

    <div class="modal fade" id="qrScannerModal" tabindex="-1" aria-labelledby="qrScannerModalLabel" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-centered">
            <div class="modal-content">
                <div class="modal-header checker-modal-header">
                    <h5 class="modal-title" id="qrScannerModalLabel">
                        <i class="fas fa-qrcode me-2"></i>Scan Gas Issuance QR
                    </h5>
                    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body">
                    <div class="qr-scanner-frame">
                        <video id="qrScannerVideo" class="qr-scanner-video" autoplay muted playsinline></video>
                        <div class="qr-scanner-target" aria-hidden="true"></div>
                    </div>
                    <div class="alert alert-info mt-3 mb-0" id="qrScannerStatus">
                        Point the camera at the gas issuance QR code.
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
                    <button type="button" class="btn btn-success" id="restartQrScannerBtn">
                        <i class="fas fa-camera me-1"></i>Restart Camera
                    </button>
                </div>
            </div>
        </div>
    </div>

    <script>
        window.gasCheckerWeeklyPriceConfig = <?= json_encode([
            'show_prompt' => $showTuesdayFuelPricePrompt,
            'week_start' => $fuelPriceTuesday,
        ], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT) ?>;
    </script>
    <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js" integrity="sha384-YvpcrYf0tY3lHB60NNkmXc5s9fDVZLESaAA55NDzOxhy9GkcIdslK1eN7N6jIeHz" crossorigin="anonymous"></script>
    <script src="gas_checker.js"></script>
</body>

</html>
