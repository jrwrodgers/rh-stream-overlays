"""Utility functions for stream overlays."""


def create_topbar_markdown(overlay_name: str, base_path: str) -> str:
    """Create header, link and markdown block for the topbar.

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.

    Returns:
    -------
        str: Markdown block for the topbar.

    """
    topbar_markdown: str = "## Topbar\n"
    topbar_markdown += (
        f"- <a href='{base_path}/topbar' target='_blank'>"
        f"{overlay_name} Overlay - Topbar</a>\n"
    )
    return topbar_markdown


def create_nodes_markdown(overlay_name: str, base_path: str, num_nodes: int) -> str:
    """Create header, links and markdown block for each node overlay (or mock nodes).

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.
        num_nodes (int): Number of nodes.

    Returns:
    -------
        str: Markdown block for the nodes.

    """
    nodes_markdown: str = "## Nodes\n"
    for i in range(num_nodes):
        nodes_markdown += (
            f"- <a href='{base_path}/node/{i + 1}' target='_blank'>"
            f"{overlay_name} Overlay - Node {i + 1}</a>\n"
        )
    return nodes_markdown


def create_leaderboard_markdown(
    overlay_name: str,
    base_path: str,
    race_classes: list,
) -> str:
    """Create leaderboard markdown block.

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.
        race_clases (list): All available race classes.

    Returns:
    -------
        str: Markdown block for the leaderboard.

    """
    leaderboard_markdown: str = "## Leaderboard / Class\n"
    # Create links for overall and class leaderboards
    leaderboard_markdown += (
        f"- <a href='{base_path}/leaderboard/0/overall' target='_blank'>"
        f"{overlay_name} Overlay - Current / Overall Leaderboard</a>\n"
    )
    leaderboard_markdown += (
        f"- <a href='{base_path}/leaderboard/0/class' target='_blank'>"
        f"{overlay_name} Overlay - Current Class</a>\n"
    )

    # Create link for specific class
    for race_class in race_classes:
        leaderboard_markdown += (
            f"- <a href='{base_path}/leaderboard/{race_class.id}/class' "
            f"target='_blank'>{overlay_name} Overlay - Class / {race_class.name}</a>\n"
        )
    return leaderboard_markdown


def create_heat_markdown(overlay_name: str, base_path: str) -> str:
    """Create markdown link for the upcoming heat overlay.

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.

    Returns:
    -------
        str: Markdown block containing the heat overlay link.

    """
    heat_markdown: str = "## Heat / Upcoming\n"
    heat_markdown += (
        f"- <a href='{base_path}/heat/upcoming' target='_blank'>"
        f"{overlay_name} Overlay - Upcoming Heat</a>\n"
    )
    return heat_markdown


def create_trackdraw_markdown(overlay_name: str, base_path: str) -> str:
    """Create markdown links for all TrackDraw overlays (map and overview).

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.

    Returns:
    -------
        str: Markdown block containing both TrackDraw overlay links.

    """
    markdown: str = "## TrackDraw\n"
    markdown += (
        f"- <a href='{base_path}/trackdraw/map' target='_blank'>"
        f"{overlay_name} Overlay - TrackDraw Map</a>\n"
    )
    markdown += (
        f"- <a href='{base_path}/trackdraw/overview' target='_blank'>"
        f"{overlay_name} Overlay - TrackDraw Overview</a>\n"
    )
    return markdown


def create_last_heat_results_markdown(overlay_name: str, base_path: str) -> str:
    """Create the markdown link for the last heat results overlay."""
    return (
        "## Heat / Last Results\n"
        f"- <a href='{base_path}/heat/last_heat_results' target='_blank'>"
        f"{overlay_name} Overlay - Last Heat Results</a>\n"
    )


def create_lap_progress_markdown(overlay_name: str, base_path: str) -> str:
    """Create the markdown link for the lap progress overlay."""
    return (
        "## Heat / Lap Progress\n"
        f"- <a href='{base_path}/heat/lap_progress' target='_blank'>"
        f"{overlay_name} Overlay - Lap Progress</a>\n"
    )


def create_heat_schedule_markdown(
    overlay_name: str, base_path: str, race_classes: list
) -> str:
    """Create markdown links for the heat schedule: all classes and each class."""
    markdown = "## Heat Schedule\n"
    markdown += (
        f"- <a href='{base_path}/heat/schedule' target='_blank'>"
        f"{overlay_name} Overlay - Heat Schedule (all classes)</a>\n"
    )
    for race_class in race_classes:
        markdown += (
            f"- <a href='{base_path}/heat/schedule/{race_class.id}' target='_blank'>"
            f"{overlay_name} Overlay - Heat Schedule / {race_class.name}</a>\n"
        )
    return markdown


def create_all_heats_markdown(
    overlay_name: str, base_path: str, race_classes: list
) -> str:
    """Create markdown links for the consecutives-by-round overlay per class."""
    markdown = "## Consecutives by Round\n"
    for race_class in race_classes:
        markdown += (
            f"- <a href='{base_path}/leaderboard/{race_class.id}/all_heats' "
            f"target='_blank'>{overlay_name} Overlay - All Heats / "
            f"{race_class.name}</a>\n"
        )
    return markdown
