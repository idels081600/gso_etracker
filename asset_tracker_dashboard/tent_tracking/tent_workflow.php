<?php

require_once dirname(__DIR__) . '/api_helpers.php';
require_once dirname(__DIR__) . '/validators.php';

const TENT_REQUEST_STATUSES = ['Pending', 'Installed', 'For Retrieval', 'Retrieved', 'Long Term'];
const TENT_AVAILABLE_STATUSES = ['Retrieved', 'On Stock', 'On_Stock', 'Available', 'null', ''];

function tent_parse_assignment_ids(mixed $value): array
{
    $text = trim((string) $value);
    return $text === '' ? [] : input_id_list($text);
}

function tent_resolve_request_status(string $requestedStatus, array $tentIds): string
{
    $status = input_enum(['status' => $requestedStatus], 'status', TENT_REQUEST_STATUSES);

    if ($tentIds === []) {
        if ($status !== 'Pending') {
            throw new InvalidArgumentException('Assign at least one tent before changing the request from Pending.');
        }
        return 'Pending';
    }

    return $status === 'Pending' ? 'Installed' : $status;
}

function tent_status_is_available(?string $status): bool
{
    return in_array(trim((string) $status), TENT_AVAILABLE_STATUSES, true);
}

function tent_inventory_status_for_request(string $requestStatus): string
{
    return $requestStatus === 'Pending' ? 'Retrieved' : $requestStatus;
}

function tent_lock_inventory_rows(mysqli $conn, array $tentIds): array
{
    if ($tentIds === []) {
        return [];
    }

    $placeholders = implode(',', array_fill(0, count($tentIds), '?'));
    $stmt = db_execute(
        $conn,
        "SELECT id, Status FROM tent_status WHERE id IN ({$placeholders}) FOR UPDATE",
        str_repeat('i', count($tentIds)),
        $tentIds
    );
    $result = mysqli_stmt_get_result($stmt);
    $rows = [];
    while ($result && ($row = mysqli_fetch_assoc($result))) {
        $rows[(int) $row['id']] = (string) $row['Status'];
    }
    mysqli_stmt_close($stmt);

    if (count($rows) !== count($tentIds)) {
        throw new InvalidArgumentException('One or more selected tent numbers do not exist.');
    }

    return $rows;
}

function tent_assert_not_assigned_elsewhere(mysqli $conn, int $requestId, array $tentIds): void
{
    if ($tentIds === []) {
        return;
    }

    $stmt = db_execute(
        $conn,
        "SELECT id, tent_no FROM tent WHERE id <> ? AND status IN ('Pending', 'Installed', 'For Retrieval', 'Long Term') FOR UPDATE",
        'i',
        [$requestId]
    );
    $result = mysqli_stmt_get_result($stmt);
    $wanted = array_fill_keys($tentIds, true);

    while ($result && ($row = mysqli_fetch_assoc($result))) {
        foreach (tent_parse_assignment_ids($row['tent_no'] ?? '') as $assignedId) {
            if (isset($wanted[$assignedId])) {
                mysqli_stmt_close($stmt);
                throw new InvalidArgumentException("Tent {$assignedId} is already assigned to another active request.");
            }
        }
    }
    mysqli_stmt_close($stmt);
}

function tent_update_inventory_statuses(mysqli $conn, array $tentIds, string $status): void
{
    foreach ($tentIds as $tentId) {
        $stmt = db_execute($conn, 'UPDATE tent_status SET Status = ? WHERE id = ?', 'si', [$status, $tentId]);
        mysqli_stmt_close($stmt);
    }
}

function tent_release_inventory(mysqli $conn, array $tentIds): void
{
    tent_update_inventory_statuses($conn, $tentIds, 'Retrieved');
}
