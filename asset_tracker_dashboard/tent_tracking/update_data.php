<?php

require_once dirname(__DIR__) . '/app_security.php';
require_once dirname(__DIR__) . '/api_helpers.php';
require_once dirname(__DIR__) . '/validators.php';
require_once dirname(__DIR__) . '/db_asset.php';
require_once __DIR__ . '/tent_workflow.php';

asset_require_auth();
asset_require_post();

try {
    $id = input_int($_POST, 'id');

    if (!isset($_POST['name1'])) {
        $location = trim((string) ($_POST['other1'] ?? '')) ?: input_string($_POST, 'Location1', 255);
        $stmt = db_execute($conn, 'UPDATE tent SET location = ? WHERE id = ?', 'si', [$location, $id]);
        mysqli_stmt_close($stmt);
        api_response(true, 'Location updated successfully.');
    }

    $numberOfTents = input_int($_POST, 'tent_no1');
    if ($numberOfTents > 300) {
        throw new InvalidArgumentException('tent_no1 exceeds available inventory.');
    }
    $date = input_date($_POST, 'datepicker1');
    $name = input_string($_POST, 'name1', 255);
    $contact = input_string($_POST, 'contact1', 30);
    if (preg_match('/^09\d{9}$/', $contact)) {
        $contact = '+63' . substr($contact, 1);
    }
    if (!preg_match('/^\+639\d{9}$/', $contact)) {
        throw new InvalidArgumentException('contact1 must use the format +639 followed by 9 digits.');
    }
    $location = input_string($_POST, 'Location1', 255);
    $purpose = input_string($_POST, 'purpose1', 255);
    $address = input_string($_POST, 'address1', 500);
    $retrievalDate = input_date($_POST, 'duration1');
    if ($retrievalDate < $date) {
        throw new InvalidArgumentException('The retrieval date cannot be before the installation date.');
    }
    $tentIds = tent_parse_assignment_ids($_POST['tentno'] ?? '');
    $requestedStatus = trim((string) ($_POST['status'] ?? 'Pending'));
    if ($tentIds !== [] && count($tentIds) !== $numberOfTents) {
        throw new InvalidArgumentException('The selected tent count must match the requested quantity.');
    }
    $finalStatus = tent_resolve_request_status($requestedStatus, $tentIds);

    mysqli_begin_transaction($conn);
    $existing = db_fetch_one($conn, 'SELECT tent_no FROM tent WHERE id = ? FOR UPDATE', 'i', [$id]);
    if (!$existing) {
        throw new InvalidArgumentException('Tent request was not found.');
    }
    $oldTentIds = tent_parse_assignment_ids($existing['tent_no'] ?? '');
    $inventoryRows = tent_lock_inventory_rows($conn, array_values(array_unique(array_merge($oldTentIds, $tentIds))));
    tent_assert_not_assigned_elsewhere($conn, $id, array_values(array_unique(array_merge($oldTentIds, $tentIds))));

    $oldTentLookup = array_fill_keys($oldTentIds, true);
    foreach ($tentIds as $tentId) {
        if (!isset($oldTentLookup[$tentId]) && !tent_status_is_available($inventoryRows[$tentId] ?? null)) {
            throw new InvalidArgumentException("Tent {$tentId} is not available.");
        }
    }

    $stmt = db_execute(
        $conn,
        'UPDATE tent SET tent_no = ?, date = ?, retrieval_date = ?, name = ?, Contact_no = ?, no_of_tents = ?, location = ?, purpose = ?, address = ?, status = ? WHERE id = ?',
        'sssssissssi',
        [implode(',', $tentIds), $date, $retrievalDate, $name, $contact, $numberOfTents, $location, $purpose, $address, $finalStatus, $id]
    );
    mysqli_stmt_close($stmt);

    $removedTentIds = array_values(array_diff($oldTentIds, $tentIds));
    tent_release_inventory($conn, $removedTentIds);
    tent_update_inventory_statuses($conn, $tentIds, tent_inventory_status_for_request($finalStatus));

    mysqli_commit($conn);
    api_response(true, 'Tent request updated successfully.');
} catch (InvalidArgumentException $error) {
    mysqli_rollback($conn);
    api_response(false, $error->getMessage(), [], 422);
} catch (Throwable $error) {
    mysqli_rollback($conn);
    api_database_error($error);
}
